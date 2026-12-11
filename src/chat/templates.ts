/**
 * Every scripted bot message, written twice — once per brand voice.
 *
 * Messages are stored in the chat as { key, vars } references rather than
 * rendered strings, so flipping the voice dropdown re-renders the whole
 * conversation instantly (a nice demo of "one flow, many brands").
 *
 * Placeholders: {name} style, filled from `vars`.
 */
import type { Voice } from '../types';

type VoiceCopy = Record<Voice, string>;

export const TEMPLATES = {
  // ── Opening ────────────────────────────────────────────────────────────
  teaser: {
    luxury: 'Good {timeOfDay}. May I help you find your next home?',
    friendly: 'Hi there 👋 Looking for a home in the Triangle?',
  },
  greeting: {
    luxury:
      'Good {timeOfDay}, and welcome to Triangle Homes. I am the firm’s digital concierge. Are you looking to buy, to sell, or simply exploring today?',
    friendly: 'Hey there 👋 Welcome to Triangle Homes! Are you buying, selling, or just browsing?',
  },
  intent_reprompt: {
    luxury: 'Are you looking to buy, to sell, or simply exploring?',
    friendly: 'So — buying, selling, or just browsing? 🙂',
  },

  // ── Buyer flow ─────────────────────────────────────────────────────────
  buyer_area: {
    luxury: 'Splendid. Which part of the Triangle interests you most?',
    friendly: 'Awesome! 🏡 Which area are you looking in?',
  },
  area_other: {
    luxury: 'Of course. Which town or neighborhood did you have in mind?',
    friendly: 'No problem! Which area are you thinking?',
  },
  area_outside: {
    luxury:
      'Thank you. {area} sits just outside our five core communities, but our agents can certainly advise you there.',
    friendly: 'Got it! {area} is just outside our usual patch, but we can still help 🙂',
  },
  buyer_budget: {
    luxury: 'And what price range are you considering? You may choose an option or type a figure, such as 450k.',
    friendly: 'What’s your budget looking like? 💰 Tap one or type something like “400k”.',
  },
  buyer_beds: {
    luxury: 'How many bedrooms would you require?',
    friendly: 'How many bedrooms do you need? 🛏️',
  },
  buyer_timeline: {
    luxury: 'When are you hoping to move?',
    friendly: 'When are you hoping to move? 📅',
  },
  buyer_preapproved: {
    luxury: 'Have you been pre-approved for a mortgage, or will you be purchasing with cash?',
    friendly: 'Are you pre-approved for a mortgage, or paying cash? 🏦',
  },
  listings_exact: {
    luxury: 'Thank you. Based on your criteria, these residences may be of interest:',
    friendly: 'Nice! Here are a few homes that fit 👇',
  },
  listings_partial: {
    luxury: 'Here is what fits your criteria, along with similar homes just outside them:',
    friendly: 'Here’s what fits, plus a couple that are close 👇',
  },
  listings_close: {
    luxury: 'Nothing matches every criterion at present, but these come closest:',
    friendly: 'Nothing’s a perfect match right now, but these are close 👇',
  },
  contact_after_listings: {
    luxury:
      'I can have an agent send you full details and arrange viewings. May I take your name?',
    friendly: 'Want an agent to send details and set up viewings? What’s your name? 😊',
  },

  // ── Seller flow ────────────────────────────────────────────────────────
  seller_address: {
    luxury: 'Wonderful. What is the address — or at least the town — of the property you are looking to sell?',
    friendly: 'Great! 🙌 What’s the address (or town) of the home you’re selling?',
  },
  seller_type: {
    luxury: 'And what type of property is it?',
    friendly: 'What kind of home is it?',
  },
  seller_timeline: {
    luxury: 'When would you ideally like to sell?',
    friendly: 'When are you hoping to sell? ⏳',
  },
  seller_valuation: {
    luxury: 'Have you had a professional valuation recently?',
    friendly: 'Have you had a valuation done yet?',
  },
  seller_comps: {
    luxury: 'For reference, here is what we are currently marketing in {area}:',
    friendly: 'Here’s what we’ve got listed in {area} right now 👀',
  },
  contact_seller: {
    luxury: 'An agent can prepare a complimentary market valuation for you. May I take your name?',
    friendly: 'One of our agents can do a free valuation for you! What’s your name? 😊',
  },

  // ── Browsing flow ──────────────────────────────────────────────────────
  browse_area: {
    luxury: 'Of course — please take your time. Is there an area you would like to explore?',
    friendly: 'Totally fine! 😊 Any area you’re curious about?',
  },
  browse_listings: {
    luxury: 'Here are a few of our current highlights:',
    friendly: 'Here are a few favorites right now ✨',
  },
  browse_offer: {
    luxury: 'Should you wish, an agent can send you new listings as they come to market.',
    friendly: 'Want us to send you new listings as they drop? 📬',
  },
  browse_decline: {
    luxury: 'Very good. Do ask me anything at all — I am here whenever you need me.',
    friendly: 'No worries! Ask me anything, anytime 🙂',
  },
  contact_updates: {
    luxury: 'Delighted to. May I take your name?',
    friendly: 'Love it! What’s your name? 😊',
  },

  // ── Contact capture ────────────────────────────────────────────────────
  ask_name: {
    luxury: 'May I take your name?',
    friendly: 'What’s your name? 😊',
  },
  name_invalid: {
    luxury: 'Forgive me — could you share just your name, for example “Jordan Lee”?',
    friendly: 'Sorry, I didn’t catch that — just your name works! e.g. Jordan Lee',
  },
  ask_phone: {
    luxury: 'Thank you, {firstName}. What is the best telephone number to reach you?',
    friendly: 'Thanks {firstName}! What’s the best number to reach you? 📱',
  },
  phone_invalid: {
    luxury:
      'My apologies, that number does not appear to be valid. Could you provide a 10-digit US number, for example (919) 555-0142?',
    friendly: 'Hmm, that number doesn’t look quite right 🤔 Could you send a 10-digit number, like 919-555-0142?',
  },
  ask_email: {
    luxury: 'And your email address? This is entirely optional — you may skip it.',
    friendly: 'And your email? (Totally optional — feel free to skip!)',
  },
  email_invalid: {
    luxury: 'That email address does not appear to be valid. Could you check it, or choose to skip?',
    friendly: 'Hmm, that email looks off 🤔 Try again, or just skip!',
  },

  // ── Wrap-ups ───────────────────────────────────────────────────────────
  done_qualified: {
    luxury:
      'Thank you, {firstName}. Your details are with our team, and an agent will be in touch {when}. In the meantime, I am happy to answer any questions.',
    friendly: 'You’re all set, {firstName}! 🎉 An agent will reach out {when}. Any questions in the meantime?',
  },
  done_updates: {
    luxury: 'Thank you, {firstName}. We shall share new listings with you as they come to market.',
    friendly: 'Done! 🎉 We’ll send new listings your way, {firstName}.',
  },
  all_set: {
    luxury: 'Very good. Should anything else come to mind, I am here.',
    friendly: 'Sounds good! I’m here if you need anything 🙂',
  },

  // ── Human handoff ──────────────────────────────────────────────────────
  handoff_ask_name: {
    luxury: 'Certainly — I shall connect you with one of our agents. May I have your name?',
    friendly: 'Of course! Let’s get you to a real person 🙋 What’s your name?',
  },
  handoff_ask_phone: {
    luxury: 'Thank you, {firstName}. What number should our agent call?',
    friendly: 'Thanks {firstName}! What number should they call? 📞',
  },
  handoff_open: {
    luxury: 'Thank you, {firstName}. An agent will call you shortly at {phone}.',
    friendly: 'Done! 📞 An agent will call you shortly at {phone}.',
  },
  handoff_closed: {
    luxury: 'Thank you, {firstName}. Our office is closed at the moment, so an agent will call you first thing {nextDay} at {phone}.',
    friendly: 'Got it! 🌙 We’re closed right now, so an agent will call you first thing {nextDay} at {phone}.',
  },
  handoff_already: {
    luxury: 'An agent has already been notified and will call you at {phone}.',
    friendly: 'You’re already in the queue! 🙌 An agent will call you at {phone}.',
  },
  resume_offer: {
    luxury: 'While you wait, shall we continue where we left off?',
    friendly: 'Want to keep going while you wait?',
  },

  // ── Viewings ───────────────────────────────────────────────────────────
  viewing_ask_name: {
    luxury: 'An excellent choice — {address}. I would be delighted to arrange a viewing. May I have your name?',
    friendly: 'Ooh, great pick! 😍 Let’s book a viewing of {address}. What’s your name?',
  },
  viewing_ask_phone: {
    luxury: 'Thank you, {firstName}. What number should our agent call to confirm a time?',
    friendly: 'Thanks {firstName}! What number should we call to lock in a time? 📞',
  },
  viewing_confirmed: {
    luxury: 'Thank you, {firstName}. An agent will call you {when} at {phone} to confirm a time to view {address}.',
    friendly: 'You’re booked in! 🗓️ An agent will call you {when} at {phone} to set a time for {address}.',
  },

  // ── Free-text questions & guardrails ───────────────────────────────────
  resume: {
    luxury: 'Now, to continue —',
    friendly: 'Back to it! 👇',
  },
  didnt_catch: {
    luxury: 'Forgive me, I did not quite catch that.',
    friendly: 'Sorry, I didn’t quite get that 🤔',
  },
  unsure_offer_human: {
    luxury:
      'I would rather not guess on that one. Would you like me to connect you with an agent who can answer it properly?',
    friendly: 'I don’t want to guess on that one 🙈 Want me to connect you with an agent who’ll know for sure?',
  },
  llm_error: {
    luxury: 'My apologies — I am unable to answer that just now. Would you like me to connect you with an agent?',
    friendly: 'Oops, I couldn’t answer that one right now 😅 Want me to connect you with an agent?',
  },
  // ── Re-asking a question (no "Awesome!" opener the second time) ─────────
  buyer_area_again: {
    luxury: 'Which part of the Triangle interests you most?',
    friendly: 'Which area are you looking in? 🏡',
  },
  seller_address_again: {
    luxury: 'What is the address, or the town, of the home you are selling?',
    friendly: 'What’s the address (or town) of the home you’re selling?',
  },
  browse_area_again: {
    luxury: 'Is there an area you would like to explore?',
    friendly: 'Any area you’re curious about?',
  },
  area_invalid: {
    luxury: 'Forgive me, I do not recognise that town. Please choose one below, or select “Other” to type a different town.',
    friendly: 'Hmm, I don’t know that town 🤔 Tap one below, or pick “Other” to type a different one.',
  },
  browse_area_invalid: {
    luxury: 'Forgive me, I do not recognise that town. Please choose one below, or select “Anywhere”.',
    friendly: 'Hmm, I don’t know that town 🤔 Tap one below, or pick “Anywhere”.',
  },

  phone_noted: {
    luxury: 'Thank you, I have noted {phone} as the best number for you.',
    friendly: 'Got it, I’ve saved {phone} as your number 📱',
  },

  // ── Small talk ─────────────────────────────────────────────────────────
  small_hello: {
    luxury: 'Hello, and welcome.',
    friendly: 'Hi there! 👋',
  },
  small_hello_done: {
    luxury: 'Hello again. How may I help you?',
    friendly: 'Hi again! 👋 What can I help you with?',
  },
  small_thanks: {
    luxury: 'You are most welcome.',
    friendly: 'You’re welcome! 😊',
  },
  small_bye: {
    luxury: 'Thank you for visiting Triangle Homes. I am here whenever you need me.',
    friendly: 'Thanks for stopping by! 👋 I’m here whenever you need me.',
  },
  sensitive_warning: {
    luxury:
      'For your security, please do not share details such as Social Security or card numbers here — we will never ask for them. I have removed it from our conversation.',
    friendly:
      'Whoa — please don’t share things like SSNs or card numbers here 🔒 We’ll never need those. I’ve removed it from the chat.',
  },
} satisfies Record<string, VoiceCopy>;

export type TemplateKey = keyof typeof TEMPLATES;

export interface TemplateRef {
  key: TemplateKey;
  vars?: Record<string, string>;
}

export function renderTemplate(ref: TemplateRef, voice: Voice): string {
  const copy: string = TEMPLATES[ref.key][voice];
  return copy.replace(/\{(\w+)\}/g, (_, name: string) => ref.vars?.[name] ?? '');
}

export const renderParts = (parts: TemplateRef[], voice: Voice) =>
  parts.map((p) => renderTemplate(p, voice)).join(' ');
