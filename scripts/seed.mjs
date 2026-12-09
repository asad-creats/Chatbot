#!/usr/bin/env node
/**
 * Seed script — generates src/data/seed.json with 15 realistic leads (each with
 * a full conversation) plus 13 abandoned chats and a backlog of unanswered
 * questions, so /admin has a meaningful funnel on first load.
 *
 *   npm run seed
 *
 * Times are stored as "minutes ago" and turned into real timestamps when the
 * browser loads the seed, so the demo never looks stale. The app copies the
 * seed into localStorage on first visit (see src/lib/seed.ts).
 *
 * All names are fictional; phone numbers use the reserved 555-01xx range and
 * emails use example.com.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const listings = JSON.parse(readFileSync(join(root, 'src/data/listings.json'), 'utf8'));
const L = Object.fromEntries(listings.map((l) => [l.id, l]));
const usd = (n) => `$${n.toLocaleString('en-US')}`;
const showed = (...ids) => `[Showed listings: ${ids.map((id) => `${L[id].address}, ${L[id].city} (${usd(L[id].price)})`).join('; ')}]`;

// ── Copy (a condensed copy of src/chat/templates.ts) ──────────────────────
const T = {
  greeting: {
    luxury: 'Good afternoon, and welcome to Triangle Homes. I am the firm’s digital concierge. Are you looking to buy, to sell, or simply exploring today?',
    friendly: 'Hey there 👋 Welcome to Triangle Homes! Are you buying, selling, or just browsing?',
  },
  area: { luxury: 'Splendid. Which part of the Triangle interests you most?', friendly: 'Awesome! 🏡 Which area are you looking in?' },
  budget: {
    luxury: 'And what price range are you considering? You may choose an option or type a figure, such as 450k.',
    friendly: 'What’s your budget looking like? 💰 Tap one or type something like “400k”.',
  },
  beds: { luxury: 'How many bedrooms would you require?', friendly: 'How many bedrooms do you need? 🛏️' },
  timeline: { luxury: 'When are you hoping to move?', friendly: 'When are you hoping to move? 📅' },
  pre: {
    luxury: 'Have you been pre-approved for a mortgage, or will you be purchasing with cash?',
    friendly: 'Are you pre-approved for a mortgage, or paying cash? 🏦',
  },
  matches: { luxury: 'Thank you. Based on your criteria, these residences may be of interest:', friendly: 'Nice! Here are a few homes that fit 👇' },
  close: { luxury: 'Nothing matches every criterion at present, but these come closest:', friendly: 'Nothing’s a perfect match right now, but these are close 👇' },
  askName: {
    luxury: 'I can have an agent send you full details and arrange viewings. May I take your name?',
    friendly: 'Want an agent to send details and set up viewings? What’s your name? 😊',
  },
  phone: { luxury: 'Thank you, {f}. What is the best telephone number to reach you?', friendly: 'Thanks {f}! What’s the best number to reach you? 📱' },
  email: { luxury: 'And your email address? This is entirely optional — you may skip it.', friendly: 'And your email? (Totally optional — feel free to skip!)' },
  done: {
    luxury: 'Thank you, {f}. Your details are with our team, and an agent will be in touch shortly. In the meantime, I am happy to answer any questions.',
    friendly: 'You’re all set, {f}! 🎉 An agent will reach out shortly. Any questions in the meantime?',
  },
  sellAddr: {
    luxury: 'Wonderful. What is the address — or at least the town — of the property you are looking to sell?',
    friendly: 'Great! 🙌 What’s the address (or town) of the home you’re selling?',
  },
  sellType: { luxury: 'And what type of property is it?', friendly: 'What kind of home is it?' },
  sellTime: { luxury: 'When would you ideally like to sell?', friendly: 'When are you hoping to sell? ⏳' },
  sellVal: { luxury: 'Have you had a professional valuation recently?', friendly: 'Have you had a valuation done yet?' },
  sellName: {
    luxury: 'An agent can prepare a complimentary market valuation for you. May I take your name?',
    friendly: 'One of our agents can do a free valuation for you! What’s your name? 😊',
  },
  browseArea: { luxury: 'Of course — please take your time. Is there an area you would like to explore?', friendly: 'Totally fine! 😊 Any area you’re curious about?' },
  browseList: { luxury: 'Here are a few of our current highlights:', friendly: 'Here are a few favorites right now ✨' },
  browseOffer: { luxury: 'Should you wish, an agent can send you new listings as they come to market.', friendly: 'Want us to send you new listings as they drop? 📬' },
  browseName: { luxury: 'Delighted to. May I take your name?', friendly: 'Love it! What’s your name? 😊' },
  browseDone: { luxury: 'Thank you, {f}. We shall share new listings with you as they come to market.', friendly: 'Done! 🎉 We’ll send new listings your way, {f}.' },
  handoffName: { luxury: 'Certainly — I shall connect you with one of our agents. May I have your name?', friendly: 'Of course! Let’s get you to a real person 🙋 What’s your name?' },
  handoffPhone: { luxury: 'Thank you, {f}. What number should our agent call?', friendly: 'Thanks {f}! What number should they call? 📞' },
  handoffDone: { luxury: 'Thank you, {f}. An agent will call you shortly at {p}.', friendly: 'Done! 📞 An agent will call you shortly at {p}.' },
  unsure: {
    luxury: 'I would rather not guess on that one. Would you like me to connect you with an agent who can answer it properly?',
    friendly: 'I don’t want to guess on that one 🙈 Want me to connect you with an agent who’ll know for sure?',
  },
  resume: { luxury: 'Now, to continue —', friendly: 'Back to it! 👇' },
};
const say = (key, voice, vars = {}) => T[key][voice].replace(/\{(\w)\}/g, (_, k) => vars[k] ?? '');

// ── Conversation builder ────────────────────────────────────────────────
class Convo {
  constructor(id, voice, minutesAgo) {
    Object.assign(this, { id, voice, minutesAgo, lines: [], steps: [], t: 0, intent: 'unknown', contactCaptured: false, leadId: null });
  }
  bot(text) {
    this.t += 3 + Math.round(text.length / 25);
    this.lines.push({ role: 'bot', text, offsetSec: this.t });
    return this;
  }
  b(key, vars) {
    return this.bot(say(key, this.voice, vars));
  }
  user(text, step) {
    this.t += 6 + Math.round(text.length / 4);
    this.lines.push({ role: 'user', text, offsetSec: this.t });
    if (step) this.steps.push(step);
    return this;
  }
  json() {
    const { id, voice, minutesAgo, lines, steps, intent, contactCaptured, leadId } = this;
    return { id, voice, minutesAgo, intent, steps, contactCaptured, leadId, lines };
  }
}

const conversations = [];
const leads = [];
const unanswered = [];
let qn = 0;
const unknownQ = (c, q) => {
  unanswered.push({ id: `q_seed_${++qn}`, question: q, minutesAgo: c.minutesAgo - 1, conversationId: c.id });
  c.user(q).b('unsure');
};

function lead(c, data) {
  c.contactCaptured = true;
  c.leadId = c.id;
  leads.push({
    id: c.id,
    minutesAgo: c.minutesAgo - Math.ceil(c.t / 60),
    email: '',
    area: '',
    budget: '',
    beds: '',
    timeline: '',
    preApproved: '',
    source: 'Website Chatbot',
    handoffRequested: 'no',
    propertyAddress: '',
    propertyType: '',
    hadValuation: '',
    viewingRequest: '',
    voice: c.voice,
    delivery: { sheet: 'seeded', crm: 'seeded' },
    ...data,
  });
}

/** Buyer path; `stopAt` simulates the visitor abandoning at that question. */
function buyer(id, voice, minutesAgo, b, stopAt) {
  const c = new Convo(id, voice, minutesAgo);
  c.intent = 'buyer';
  c.b('greeting').user('Buying', 'intent').b('area');
  if (stopAt === 'area') return conversations.push(c.json());
  c.user(b.area, 'buyer_area').b('budget');
  if (b.question) {
    if (b.question.known) c.user(b.question.q).bot(b.question.a);
    else unknownQ(c, b.question.q);
    c.b('resume').b('budget');
  }
  if (stopAt === 'budget') return conversations.push(c.json());
  c.user(b.budgetTyped ?? b.budget, 'buyer_budget').b('beds').user(b.beds, 'buyer_beds');
  c.b('timeline').user(b.timeline, 'buyer_timeline').b('pre');
  if (stopAt === 'pre') return conversations.push(c.json());
  c.user(b.preLabel, 'buyer_preapproved');
  c.b(b.exact ? 'matches' : 'close').bot(showed(...b.homes));
  c.steps.push('listings_shown');
  c.b('askName');
  if (stopAt === 'name') return conversations.push(c.json());
  const first = b.name?.split(' ')[0];
  c.user(b.name, 'contact_name').b('phone', { f: first });
  if (stopAt === 'phone') {
    c.user('I’d rather not share my number yet');
    c.bot(voice === 'luxury' ? 'Very good. Should anything else come to mind, I am here.' : 'Sounds good! I’m here if you need anything 🙂');
    return conversations.push(c.json());
  }
  c.user(b.phone, 'contact_phone').b('email');
  c.user(b.email || 'Skip', b.email ? 'contact_email' : undefined);
  c.b('done', { f: first });
  if (b.viewing) {
    c.user(`I’d like to book a viewing of ${L[b.viewing].address}.`, 'viewing');
    c.bot(
      voice === 'luxury'
        ? `Thank you, ${first}. An agent will call you shortly at ${b.phone} to confirm a time to view ${L[b.viewing].address}.`
        : `You’re booked in! 🗓️ An agent will call you shortly at ${b.phone} to set a time for ${L[b.viewing].address}.`,
    );
  }
  if (b.handoff) {
    c.user('Can someone call me today?', 'handoff').b('handoffDone', { f: first, p: b.phone });
  }
  lead(c, {
    name: b.name,
    phone: b.phone,
    email: b.email ?? '',
    intent: 'buyer',
    area: b.area,
    budget: b.budgetLabel ?? b.budget,
    beds: b.beds,
    timeline: b.timeline,
    preApproved: b.pre,
    score: b.score,
    handoffRequested: b.handoff ? 'yes' : 'no',
    viewingRequest: b.viewing ? `${L[b.viewing].address}, ${L[b.viewing].city} (${b.viewing})` : '',
    summary: b.summary,
  });
  conversations.push(c.json());
}

function seller(id, voice, minutesAgo, s, stopAt) {
  const c = new Convo(id, voice, minutesAgo);
  c.intent = 'seller';
  c.b('greeting').user('Selling', 'intent').b('sellAddr');
  if (stopAt === 'address') return conversations.push(c.json());
  c.user(s.address, 'seller_address').b('sellType').user(s.type, 'seller_type');
  c.b('sellTime').user(s.timeline, 'seller_timeline').b('sellVal').user(s.valuationLabel, 'seller_valuation');
  if (s.comps) c.bot(voice === 'luxury' ? `For reference, here is what we are currently marketing in ${s.area}:` : `Here’s what we’ve got listed in ${s.area} right now 👀`).bot(showed(...s.comps));
  const first = s.name.split(' ')[0];
  c.b('sellName').user(s.name, 'contact_name').b('phone', { f: first }).user(s.phone, 'contact_phone');
  c.b('email').user(s.email || 'Skip', s.email ? 'contact_email' : undefined).b('done', { f: first });
  if (s.handoff) c.user('Actually, can I talk to a real person?', 'handoff').b('handoffDone', { f: first, p: s.phone });
  lead(c, {
    name: s.name,
    phone: s.phone,
    email: s.email ?? '',
    intent: 'seller',
    area: s.area,
    timeline: s.timeline,
    score: s.score,
    handoffRequested: s.handoff ? 'yes' : 'no',
    propertyAddress: s.address,
    propertyType: s.type,
    hadValuation: s.valuation,
    summary: s.summary,
  });
  conversations.push(c.json());
}

function browser(id, voice, minutesAgo, b) {
  const c = new Convo(id, voice, minutesAgo);
  c.intent = 'browser';
  c.b('greeting').user('Just browsing', 'intent').b('browseArea').user(b.area, 'browse_area');
  c.b('browseList').bot(showed(...b.homes)).b('browseOffer');
  if (b.question) {
    unknownQ(c, b.question);
    c.b('resume').b('browseOffer');
  }
  if (!b.name) {
    c.user('No thanks', 'browse_offer');
    return conversations.push(c.json());
  }
  const first = b.name.split(' ')[0];
  c.user('Yes, send me listings', 'browse_offer').b('browseName').user(b.name, 'contact_name');
  c.b('phone', { f: first }).user(b.phone, 'contact_phone').b('email').user(b.email, 'contact_email').b('browseDone', { f: first });
  lead(c, {
    name: b.name,
    phone: b.phone,
    email: b.email,
    intent: 'browser',
    area: b.area,
    score: 'COLD',
    summary: b.summary,
  });
  conversations.push(c.json());
}

// ── 15 leads ───────────────────────────────────────────────────────────
buyer('c_seed_01', 'friendly', 42, {
  area: 'Cary', budget: '$300–500k', beds: '3+', timeline: '0–3 months', pre: 'yes', preLabel: 'Yes (pre-approved or cash)',
  exact: false, homes: ['th-103', 'th-106', 'th-105'], name: 'Maya Thompson', phone: '(919) 555-0134', email: 'maya.t@example.com',
  viewing: 'th-103', score: 'HOT',
  summary: 'Pre-approved buyer wants a 3+ bed home in Cary for $300–500k within 3 months; booked a viewing of 118 Maple Crest Ct.',
});
buyer('c_seed_02', 'luxury', 95, {
  area: 'Raleigh', budget: '$500–750k', beds: '4+', timeline: '0–3 months', pre: 'yes', preLabel: 'Yes (pre-approved or cash)',
  exact: true, homes: ['th-101', 'th-104'], name: 'Daniel Okafor', phone: '(984) 555-0112', email: 'd.okafor@example.com',
  handoff: true, score: 'HOT',
  summary: 'Cash buyer seeking a 4+ bed Raleigh home at $500–750k within 3 months; interested in 2108 Glenwood Ridge Ln and asked for a call today.',
});
buyer('c_seed_03', 'friendly', 260, {
  area: 'Apex', budget: '$300–500k', beds: '3+', timeline: '3–6 months', pre: 'yes', preLabel: 'Yes (pre-approved or cash)',
  exact: true, homes: ['th-105', 'th-106'], name: 'Priya Raman', phone: '(919) 555-0187', email: 'priya.raman@example.com',
  question: { q: 'How do viewings work?', a: 'Tap “Book a viewing” on any listing and share your name and number — an agent will call to confirm a time, usually within one business day. 🏡', known: true },
  score: 'WARM',
  summary: 'Pre-approved buyer looking in Apex, $300–500k, 3+ beds, planning to move in 3–6 months; asked how viewings work.',
});
seller('c_seed_04', 'luxury', 410, {
  address: '1820 Club Blvd, Durham', area: 'Durham', type: 'Single-family', timeline: '0–3 months', valuation: 'No, would like one',
  valuationLabel: 'No — I’d like one', comps: ['th-107', 'th-108'], name: 'Marcus Bell', phone: '(919) 555-0156', handoff: true, score: 'HOT',
  summary: 'Selling a single-family home at 1820 Club Blvd, Durham within 3 months; wants a free valuation and requested an agent call.',
});
buyer('c_seed_05', 'friendly', 780, {
  area: 'Raleigh', budget: 'Under $300k', beds: '1+', timeline: '0–3 months', pre: 'no', preLabel: 'No',
  exact: false, homes: ['th-102', 'th-110'], name: 'Sofia Alvarez', phone: '(919) 555-0171', score: 'WARM',
  question: { q: 'How do I get pre-approved?', a: 'Reach out to a mortgage lender with recent pay stubs, W-2s, bank statements and ID — they’ll usually issue a pre-approval letter in 1–3 business days. We can share local lenders too! 🏦', known: true },
  summary: 'First-time buyer wants a Raleigh condo under $300k within 3 months but is not yet pre-approved; asked how to get pre-approved.',
});
browser('c_seed_06', 'friendly', 1150, {
  area: 'Wake Forest', homes: ['th-109', 'th-110'], name: 'Ethan Brooks', phone: '(984) 555-0193', email: 'ethan.brooks@example.com',
  summary: 'Browsing Wake Forest listings and opted in to new-listing updates; no timeline given.',
});
buyer('c_seed_07', 'luxury', 1620, {
  area: 'Durham', budget: '$300–500k', beds: '2+', timeline: '6+ months', pre: 'not sure', preLabel: 'Not sure',
  exact: true, homes: ['th-107', 'th-108'], name: 'Grace Kim', phone: '(919) 555-0128', email: 'gracekim@example.com', score: 'COLD',
  summary: 'Early-stage buyer exploring Durham at $300–500k with 2+ beds, 6+ months out and unsure about financing.',
});
buyer('c_seed_08', 'luxury', 2300, {
  area: 'Wake Forest', budget: '$750k+', beds: '4+', timeline: '0–3 months', pre: 'yes', preLabel: 'Yes (pre-approved or cash)',
  exact: false, homes: ['th-109', 'th-101'], name: 'James Whitfield', phone: '(919) 555-0140', email: 'jwhitfield@example.com', score: 'HOT',
  viewing: 'th-109',
  summary: 'Relocating executive, pre-approved, wants a 4+ bed Wake Forest home over $750k within 3 months; booked a viewing of 3320 Heritage Oaks Dr.',
});
seller('c_seed_09', 'friendly', 3050, {
  address: '77 Kildaire Woods Ct, Cary', area: 'Cary', type: 'Townhome', timeline: '3–6 months', valuation: 'Yes', valuationLabel: 'Yes, recently',
  comps: ['th-103', 'th-104'], name: 'Aisha Johnson', phone: '(919) 555-0163', email: 'aisha.j@example.com', score: 'WARM',
  summary: 'Plans to sell a Cary townhome (77 Kildaire Woods Ct) in 3–6 months; already has a recent valuation.',
});
buyer('c_seed_10', 'friendly', 4200, {
  area: 'Apex', budget: '$300–500k', budgetTyped: 'around 450k', budgetLabel: 'Up to $450,000', beds: '3+', timeline: '0–3 months', pre: 'not sure',
  preLabel: 'Not sure', exact: true, homes: ['th-105', 'th-106'], name: 'Luis Moreno', phone: '(984) 555-0105', score: 'WARM',
  question: { q: 'Are there good schools near the Apex homes?' },
  summary: 'Buyer wants 3+ beds in Apex up to about $450k within 3 months, unsure about pre-approval; asked about schools (not in our FAQ).',
});
buyer('c_seed_11', 'luxury', 5600, {
  area: 'Cary', budget: '$500–750k', beds: '4+', timeline: '3–6 months', pre: 'yes', preLabel: 'Yes (pre-approved or cash)',
  exact: false, homes: ['th-104', 'th-101'], name: 'Hannah Lee', phone: '(919) 555-0119', email: 'hannah.lee@example.com', handoff: true, score: 'WARM',
  question: { q: 'What are the HOA fees for the Cary townhome?' },
  summary: 'Pre-approved buyer targeting 4+ bed homes in Cary at $500–750k in 3–6 months; asked about HOA fees and requested a call.',
});
seller('c_seed_12', 'luxury', 7400, {
  address: '88 Hillsborough St, Unit 5, Raleigh', area: 'Raleigh', type: 'Condo', timeline: '6+ months', valuation: 'No', valuationLabel: 'Not yet',
  comps: ['th-102'], name: 'Robert Chen', phone: '(919) 555-0177', score: 'COLD',
  summary: 'Considering selling a downtown Raleigh condo in 6+ months; no valuation yet.',
});
{
  // Handoff-first visitor: skipped the questions entirely.
  const c = new Convo('c_seed_13', 'friendly', 9100);
  c.b('greeting').user('I’d like to talk to an agent.', 'handoff').b('handoffName');
  c.user('Olivia Martin', 'contact_name').b('handoffPhone', { f: 'Olivia' }).user('919-555-0148', 'contact_phone');
  c.b('handoffDone', { f: 'Olivia', p: '(919) 555-0148' });
  lead(c, {
    name: 'Olivia Martin', phone: '(919) 555-0148', intent: 'unknown', score: 'WARM', handoffRequested: 'yes',
    summary: 'Asked for an agent straight away without answering qualifying questions; call back to qualify.',
  });
  conversations.push(c.json());
}
buyer('c_seed_14', 'friendly', 11200, {
  area: 'Raleigh', budget: '$300–500k', beds: '2+', timeline: '0–3 months', pre: 'yes', preLabel: 'Yes (pre-approved or cash)',
  exact: false, homes: ['th-107', 'th-108', 'th-106'], name: 'Kevin Patel', phone: '(984) 555-0131', email: 'kpatel@example.com',
  viewing: 'th-107', score: 'HOT',
  question: { q: 'Do you allow pets in the condos?' },
  summary: 'Pre-approved buyer, $300–500k, 2+ beds, moving within 3 months; no Raleigh match so booked a viewing of the Durham loft condo; asked about pets.',
});
browser('c_seed_15', 'luxury', 16800, {
  area: 'Raleigh', homes: ['th-101', 'th-102'], name: 'Emily Davis', phone: '(919) 555-0185', email: 'emily.davis@example.com',
  question: 'Do you help with rentals?',
  summary: 'Browsing Raleigh listings and asked about rentals (not offered); opted in to new-listing updates.',
});

// ── 13 abandoned chats (the drop-off the funnel should reveal) ─────────
const abandonedQuestions = [
  ['c_seed_a01', 'friendly', 75, 'Is Wake Forest prone to flooding?'],
  ['c_seed_a02', 'luxury', 820, null],
  ['c_seed_a03', 'friendly', 2900, 'What are the HOA fees for the Cary townhome?'],
  ['c_seed_a04', 'friendly', 8800, null],
];
for (const [id, voice, ago, q] of abandonedQuestions) {
  const c = new Convo(id, voice, ago);
  c.b('greeting');
  if (q) unknownQ(c, q);
  conversations.push(c.json());
}
buyer('c_seed_a05', 'friendly', 130, {}, 'area');
buyer('c_seed_a06', 'luxury', 3700, {}, 'area');
buyer('c_seed_a07', 'friendly', 610, { area: 'Raleigh' }, 'budget');
buyer('c_seed_a08', 'friendly', 2050, { area: 'Durham', question: { q: 'Are there good schools near the Apex homes?' } }, 'budget');
buyer('c_seed_a09', 'luxury', 6900, { area: 'Cary' }, 'budget');
buyer('c_seed_a10', 'friendly', 1380, { area: 'Apex', budget: '$300–500k', beds: '3+', timeline: '3–6 months' }, 'pre');
buyer(
  'c_seed_a11', 'friendly', 4800,
  { area: 'Cary', budget: '$300–500k', beds: '3+', timeline: '6+ months', preLabel: 'Not sure', exact: true, homes: ['th-103', 'th-106'] },
  'name',
);
buyer(
  'c_seed_a12', 'luxury', 10100,
  { area: 'Raleigh', budget: '$500–750k', beds: '3+', timeline: '0–3 months', preLabel: 'No', exact: true, homes: ['th-104', 'th-101'], name: 'Chris Walker' },
  'phone',
);
seller('c_seed_a13', 'friendly', 5200, {}, 'address');

// Unanswered questions not tied to a full conversation above
unanswered.push(
  { id: `q_seed_${++qn}`, question: 'Is there a fee to cancel the buyer agreement?', minutesAgo: 3300, conversationId: 'c_seed_09' },
  { id: `q_seed_${++qn}`, question: "What's the property tax rate in Durham?", minutesAgo: 12500, conversationId: 'c_seed_07' },
  { id: `q_seed_${++qn}`, question: 'Do you allow pets in the condos?', minutesAgo: 14000, conversationId: 'c_seed_15' },
);

const seed = { version: 1, generatedAt: new Date().toISOString(), conversations, leads, unanswered };
writeFileSync(join(root, 'src/data/seed.json'), JSON.stringify(seed, null, 2) + '\n');
console.log(`Seeded ${leads.length} leads, ${conversations.length} conversations, ${unanswered.length} unanswered questions → src/data/seed.json`);
