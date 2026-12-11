/**
 * Deterministic parsers for typed answers. The flow tries these first so a
 * visitor can type "400k" instead of tapping a button; anything they can't
 * parse is treated as a free-text question for the LLM.
 */
import type { BudgetBucket, PreApproval, PropertyType, Timeline } from '../types';
import { AREAS } from './knowledge';

export type Parsed<T> = { ok: true; value: T } | { ok: false };
const fail = { ok: false } as const;
const ok = <T,>(value: T): Parsed<T> => ({ ok: true, value });

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Everyday words that show up in sentences but not in place names or people's
 * names ("my mom is sick", "i dont know yet"). Deliberately excludes words
 * that are also names, like "will" or "may".
 */
const SENTENCE_WORDS = new Set(
  ("i i'm im i've ive i'd me my mine myself you you're your we we're our us they they're them their he he's she she's his her it it's its " +
    "is am are was were be been being have has had do does did don't dont doesn't didn't not can't cant won't wont " +
    "want wanna need just really very so because but if then than please thanks thank lol haha idk hmm ok okay " +
    "sick ill sorry hi hello hey this that these those what why how who there here about with").split(' '),
);

/** True when the text contains words that make it read like a sentence, not a name. */
export function readsLikeSentence(text: string): boolean {
  return norm(text)
    .replace(/[’]/g, "'")
    .split(/[^\p{L}']+/u)
    .some((w) => SENTENCE_WORDS.has(w));
}

/** 1–4 words of letters that could plausibly be a town ("Chapel Hill", "Holly Springs"). */
export function looksLikePlaceName(text: string): boolean {
  const t = text.trim();
  return wordCount(t) >= 1 && wordCount(t) <= 4 && t.length <= 40 && /^[\p{L} .'’-]+$/u.test(t) && !readsLikeSentence(t);
}

/** Heuristic: does this message read like a question rather than an answer? */
export function looksLikeQuestion(text: string): boolean {
  const t = norm(text);
  if (t.includes('?')) return true;
  return /^(what|whats|what's|where|when|which|who|why|how|do|does|did|can|could|is|are|will|would|should|any|tell me|show me|i want to know|i'd like to know)\b/.test(
    t,
  );
}

export const wordCount = (text: string) => norm(text).split(' ').filter(Boolean).length;

// ─── Intent ───────────────────────────────────────────────────────────────
export function parseIntent(text: string): Parsed<'buyer' | 'seller' | 'browser'> {
  const t = norm(text);
  if (/\b(sell|selling|list my|listing my)\b/.test(t)) return ok('seller');
  if (/\b(buy|buying|purchase|purchasing|looking for a (home|house|condo|townhome))\b/.test(t)) return ok('buyer');
  if (/\b(brows|just looking|looking around|curious|research)/.test(t)) return ok('browser');
  return fail;
}

// ─── Area ─────────────────────────────────────────────────────────────────
/** Returns one of the served areas if the text mentions it. */
export function findArea(text: string): string | null {
  const t = norm(text);
  for (const area of AREAS) {
    if (t.includes(area.toLowerCase())) return area;
  }
  if (/\bwake\s?forrest\b/.test(t)) return 'Wake Forest'; // common misspelling
  return null;
}

/**
 * Towns around the Triangle that we don't list in but an agent can still help
 * with. Typed at the area question, these get the "just outside our usual
 * patch" reply; other unknown words ("two", "cheap") are not taken as a town.
 */
const NEARBY_TOWNS = [
  'Chapel Hill', 'Carrboro', 'Hillsborough', 'Morrisville', 'Holly Springs', 'Fuquay-Varina', 'Fuquay Varina',
  'Garner', 'Knightdale', 'Wendell', 'Zebulon', 'Rolesville', 'Youngsville', 'Clayton', 'Pittsboro', 'Mebane',
  'Creedmoor', 'Butner', 'Louisburg', 'Smithfield', 'Angier', 'Sanford', 'Wake County', 'Chatham County',
  'Research Triangle Park', 'RTP', 'Brier Creek', 'North Hills', 'Downtown Raleigh', 'Downtown Durham',
];

/** A nearby town we don't list in, or a "Town, NC" the visitor typed. */
export function findNearbyTown(text: string): string | null {
  const t = norm(text);
  const town = NEARBY_TOWNS.find((n) => new RegExp(`\\b${n.toLowerCase().replace(/[-\s]/g, '[-\\s]?')}\\b`).test(t));
  if (town) return town === 'Fuquay Varina' ? 'Fuquay-Varina' : town;
  const nc = /^([\p{L} .'’-]+?),?\s+(nc|north carolina)$/iu.exec(text.trim());
  if (nc && looksLikePlaceName(nc[1])) return nc[1].replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return null;
}

/** Greetings, thanks, goodbyes and fillers: replied to by the script, not the LLM. */
export type SmallTalk = 'hello' | 'thanks' | 'bye' | 'ack';
export function smallTalk(text: string): SmallTalk | null {
  const t = norm(text).replace(/[!.,?🙂😊👋]+/gu, '').trim();
  if (/^(hi+|hey+|hello+|hiya|howdy|yo|greetings|good (morning|afternoon|evening))( there| again)?$/.test(t)) return 'hello';
  if (/^(thanks|thank you|thank u|thx|ty|cheers|appreciate it|much appreciated)( so much| a lot| very much)?$/.test(t)) return 'thanks';
  if (/^(bye+|goodbye|good bye|see ya|see you|cya|later|that'?s all|that is all|nothing else|i'?m done|all done)$/.test(t)) return 'bye';
  if (/^(ok+|okay|k|kk|cool|great|nice|alright|all right|got it|hmm+|lol|haha+|wow|awesome)$/.test(t)) return 'ack';
  return null;
}

// ─── Budget ───────────────────────────────────────────────────────────────
export interface BudgetValue {
  label: string; // shown in the lead record
  bucket: BudgetBucket;
  min: number;
  max: number; // Infinity for the top bucket
}

const BUCKETS: { bucket: BudgetBucket; min: number; max: number }[] = [
  { bucket: 'Under $300k', min: 0, max: 300_000 },
  { bucket: '$300–500k', min: 300_000, max: 500_000 },
  { bucket: '$500–750k', min: 500_000, max: 750_000 },
  { bucket: '$750k+', min: 750_000, max: Number.POSITIVE_INFINITY },
];

export function bucketFor(amount: number): BudgetBucket {
  if (amount < 300_000) return 'Under $300k';
  if (amount <= 500_000) return '$300–500k';
  if (amount <= 750_000) return '$500–750k';
  return '$750k+';
}

export function budgetFromBucket(bucket: BudgetBucket): BudgetValue {
  const b = BUCKETS.find((x) => x.bucket === bucket)!;
  return { label: bucket, bucket, min: b.min, max: b.max };
}

/**
 * Pulls dollar amounts out of free text. Understands "400k", "$400,000",
 * "around 400" (assumed thousands), "1.2m", "350-450k".
 */
export function extractAmounts(text: string): number[] {
  const t = norm(text).replace(/,/g, '');
  const amounts: number[] = [];
  const re = /\$?\s*(\d+(?:\.\d+)?)\s*(k|m|mil|million|thousand|grand)?\b/g;
  // A trailing unit applies to a preceding bare number in a range: "350-450k".
  const rangeUnit = /(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*\$?\s*\d+(?:\.\d+)?\s*(k|m)\b/.exec(t)?.[2];
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    let n = parseFloat(m[1]);
    const unit = m[2] ?? (rangeUnit && amounts.length === 0 ? rangeUnit : undefined);
    if (unit === 'k' || unit === 'thousand' || unit === 'grand') n *= 1_000;
    else if (unit === 'm' || unit === 'mil' || unit === 'million') n *= 1_000_000;
    else if (n >= 50 && n < 10_000) n *= 1_000; // "around 400" → $400k
    else if (n < 50) continue; // beds, months etc. — not a price
    if (n >= 50_000 && n <= 20_000_000) amounts.push(Math.round(n));
  }
  return amounts;
}

export function parseBudget(text: string): Parsed<BudgetValue> {
  const t = norm(text);
  // Exact bucket labels (also what the buttons send).
  const exact = BUCKETS.find((b) => norm(b.bucket) === t);
  if (exact) return ok(budgetFromBucket(exact.bucket));

  const amounts = extractAmounts(t);
  if (amounts.length === 0) return fail;

  const isRange = amounts.length >= 2;
  const max = Math.max(...amounts);
  const min = isRange ? Math.min(...amounts) : 0;
  const above = /\b(over|above|more than|at least|min(imum)?|from|starting)\b/.test(t) && !isRange;
  const fmt = (n: number) => `$${n.toLocaleString('en-US')}`;

  if (above) {
    return ok({ label: `${fmt(max)}+`, bucket: bucketFor(max), min: max, max: Number.POSITIVE_INFINITY });
  }
  return ok({
    label: isRange ? `${fmt(min)}–${fmt(max)}` : `Up to ${fmt(max)}`,
    bucket: bucketFor(max),
    // For a single "around X" figure, look at homes roughly 60–105% of it.
    min: isRange ? min : Math.round(max * 0.6),
    max: isRange ? max : Math.round(max * 1.05),
  });
}

// ─── Bedrooms ─────────────────────────────────────────────────────────────
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, studio: 0 };

export function parseBeds(text: string): Parsed<number> {
  const t = norm(text);
  const word = Object.keys(NUMBER_WORDS).find((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (word) return ok(NUMBER_WORDS[word]);
  const m = /(\d+)\s*\+?\s*(bed|bd|br|bedroom|bedrooms)?/.exec(t);
  if (!m) return fail;
  const n = parseInt(m[1], 10);
  if (n > 10) return fail; // that's probably a price, not bedrooms
  return ok(n);
}

/** Finds an explicit bedroom count in a question ("3-bed", "three bedroom"). */
export function findBedsInQuestion(text: string): number | null {
  const t = norm(text);
  const m = /(\d+|one|two|three|four|five)\s*[- ]?\s*(bed|bd|br|bedroom)/.exec(t);
  if (!m) return null;
  return /\d/.test(m[1]) ? parseInt(m[1], 10) : NUMBER_WORDS[m[1]];
}

// ─── Timeline ─────────────────────────────────────────────────────────────
export function parseTimeline(text: string): Parsed<Timeline> {
  const t = norm(text);
  if (t === '0–3 months' || t === '0-3 months') return ok('0-3 months');
  if (t === '3–6 months' || t === '3-6 months') return ok('3-6 months');
  if (t === '6+ months') return ok('6+ months');
  if (/\b(asap|now|immediately|right away|soon|this month|next month|few weeks|couple (of )?weeks)\b/.test(t)) return ok('0-3 months');
  if (/\b(a |one |1 )?(couple|few|two|three)( of)? months\b/.test(t)) return ok('0-3 months');
  if (/\b(four|five|six) months\b|\bhalf a year\b|\bsix months\b/.test(t)) return ok('3-6 months');
  if (/\b(next year|no rush|not sure|someday|eventually|a while|later|just exploring|a year|years)\b/.test(t)) return ok('6+ months');
  // "this spring", "by summer": months from now until the middle of that season.
  const season = /\b(spring|summer|fall|autumn|winter)\b/.exec(t);
  if (season) {
    const mid = { spring: 3, summer: 6, fall: 9, autumn: 9, winter: 0 }[season[1] as 'spring'];
    const ahead = (mid - new Date().getMonth() + 12) % 12;
    return ok(ahead <= 3 ? '0-3 months' : ahead <= 6 ? '3-6 months' : '6+ months');
  }
  if (/\b(end of (the )?year|this year|by christmas|holidays)\b/.test(t)) {
    const ahead = 11 - new Date().getMonth();
    return ok(ahead <= 3 ? '0-3 months' : ahead <= 6 ? '3-6 months' : '6+ months');
  }
  const m = /(\d+)\s*(week|wk|month|mo|year|yr)/.exec(t);
  if (m) {
    const n = parseInt(m[1], 10);
    const unit = m[2];
    const months = unit.startsWith('w') ? n / 4 : unit.startsWith('y') ? n * 12 : n;
    if (months <= 3) return ok('0-3 months');
    if (months <= 6) return ok('3-6 months');
    return ok('6+ months');
  }
  return fail;
}

// ─── Yes / no style answers ──────────────────────────────────────────────
export function parsePreApproval(text: string): Parsed<PreApproval> {
  const t = norm(text);
  if (/\b(not sure|unsure|don'?t know|idk|maybe|no idea)\b/.test(t)) return ok('not sure');
  // Check negatives first so "not pre-approved" isn't read as a yes.
  if (/\b(no|nope|not yet|nah|haven'?t|have not|not (been |yet )?(pre-?)?approved)\b/.test(t)) return ok('no');
  if (/\b(working on it|in progress|applying|applied|waiting|pending|getting (it|one|pre-?approved)|about to|soon)\b/.test(t)) return ok('no');
  if (/\b(yes|yep|yeah|yup|cash|pre-?approved|approved|have a letter)\b/.test(t)) return ok('yes');
  return fail;
}

export function parseYesNo(text: string): Parsed<'yes' | 'no'> {
  const t = norm(text);
  if (/\b(no|nope|not yet|haven'?t|nah|never)\b/.test(t)) return ok('no');
  if (/\b(yes|yep|yeah|yup|sure|did|have|recently)\b/.test(t)) return ok('yes');
  return fail;
}

export function parsePropertyType(text: string): Parsed<PropertyType | 'other'> {
  const t = norm(text);
  if (/\b(condo|apartment|flat)\b/.test(t)) return ok('condo');
  if (/\b(town ?home|town ?house|row ?house)\b/.test(t)) return ok('townhome');
  if (/\b(single[- ]?family|house|detached|ranch|colonial)\b/.test(t)) return ok('single-family');
  if (/\b(other|land|lot|duplex|mobile|multi)/.test(t)) return ok('other');
  return fail;
}

// ─── Contact details ─────────────────────────────────────────────────────
/** Accepts 1–4 words of letters, apostrophes, hyphens and periods. */
export function parseName(text: string): Parsed<string> {
  let t = text.trim().replace(/\s+/g, ' ');
  t = t.replace(/^(hi|hello|hey)[,!.]?\s+/i, '').replace(/^(my name is|my name's|i'm|i am|it's|this is|call me)\s+/i, '');
  t = t.replace(/[.!]+$/, '');
  // A "?" means a question; question words without one ("what are your hours")
  // are caught by readsLikeSentence, so a name like "Will Mayfield" still works.
  if (text.includes('?') || /\d|@/.test(t)) return fail;
  const words = t.split(' ');
  if (words.length < 1 || words.length > 4 || t.length < 2 || t.length > 60) return fail;
  if (!/^[\p{L}][\p{L}'’.\- ]*$/u.test(t)) return fail;
  if (readsLikeSentence(t)) return fail; // "my mom is sick" isn't a name
  if (smallTalk(t)) return fail; // nor is "bye" or "cool"
  if (/^(no|yes|skip|none|n\/a|nope|ok|okay|sure|thanks|thank you|hi|hello|hey|buying|selling)$/i.test(t)) return fail;
  // Title-case each word for the CRM ("jordan lee" → "Jordan Lee").
  return ok(words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '));
}

/** US phone numbers: 10 digits, or 11 starting with 1. Returns "(919) 555-0142". */
export function parsePhone(text: string): Parsed<string> {
  const digits = text.replace(/\D/g, '');
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (ten.length !== 10) return fail;
  // Any 10 digits is accepted (people try the demo with made-up numbers, and an
  // agent can always correct one); only reject obvious junk like 0000000000.
  if (/^(\d)\1{9}$/.test(ten) || ten === '0123456789') return fail;
  return ok(`(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`);
}

const PHONE_IN_TEXT = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const EMAIL_IN_TEXT = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

/** A phone number anywhere in a message ("call me at 919-555-0142 after 5"). */
export function findPhone(text: string): string | null {
  const m = PHONE_IN_TEXT.exec(text);
  if (!m) return null;
  const p = parsePhone(m[0]);
  return p.ok ? p.value : null;
}

/** An email address anywhere in a message. */
export function findEmail(text: string): string | null {
  const m = EMAIL_IN_TEXT.exec(text);
  return m ? m[0].toLowerCase() : null;
}

/**
 * The message with any phone number and email taken out, so "Ana Ruiz,
 * 919-555-0142" leaves "Ana Ruiz" for the name parser.
 */
export function withoutContactDetails(text: string): string {
  return text
    .replace(PHONE_IN_TEXT, ' ')
    .replace(EMAIL_IN_TEXT, ' ')
    .replace(/\b(my (phone|cell|number|email)( number)? is|phone|cell|number|email|and|at)\b/gi, ' ')
    .replace(/[,;:|/]+|\s[–—-]+\s/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseEmail(text: string): Parsed<string> {
  const t = text.trim().toLowerCase();
  if (t.length > 254) return fail;
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? ok(t) : fail;
}

export const isSkip = (text: string) => /^(skip|no( thanks)?|none|n\/a|prefer not|no email|pass)\b/i.test(text.trim());
