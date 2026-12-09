/**
 * Offline answerer, used when the LLM endpoint isn't configured or reachable
 * (e.g. a static deploy or no GROQ_API_KEY). It answers listing searches and
 * FAQ questions straight from the JSON data, and admits when it doesn't know.
 *
 * It returns the same shape as the LLM endpoint so the chat engine doesn't
 * care which one answered.
 */
import type { Voice } from '../types';
import { FAQ, LISTINGS, formatPrice, TYPE_LABEL } from './knowledge';
import { extractAmounts, findArea, findBedsInQuestion } from './parsers';
import { filterListings } from './matching';
import type { AnswerResult } from './api';

const LISTING_WORDS =
  /\b(home|homes|house|houses|listing|listings|condo|condos|townhome|townhomes|townhouse|property|properties|bed|beds|bedroom|bath|for sale|available|under|below|less than|cheapest|cheaper|price|priced|sq ?ft|garage|pool)\b/;

function typeFromText(t: string): string | null {
  if (/\bcondos?\b|apartment/.test(t)) return 'condo';
  if (/town ?homes?|town ?houses?/.test(t)) return 'townhome';
  if (/single[- ]family|detached/.test(t)) return 'single-family';
  return null;
}

const join = (items: string[]) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/**
 * Topics our data says nothing about. A question like "Do you allow pets in the
 * condos?" mentions condos, but answering with a list of condos would imply a
 * "yes" we can't back up — so these are always declined.
 */
const NOT_IN_DATA =
  /\b(pets?|dogs?|cats?|hoa|schools?|tax|taxes|flood|flooding|crime|safe|safety|rent|rental|rentals|lease|utilities|internet|commute|insurance|solar|noise|neighbou?rs?|zoning|inspection|closing costs?|interest rates?|mortgage rates?)\b/;

const NOT_SURE: AnswerResult = { answer: '', listingIds: [], confident: false, wantsHuman: false };

export function localAnswer(question: string, voice: Voice): AnswerResult {
  const t = question.toLowerCase();
  if (NOT_IN_DATA.test(t)) return NOT_SURE;

  // 0) A specific listing by address ("Tell me more about 118 Maple Crest Ct")
  const named = LISTINGS.find((l) => t.includes(l.address.split(',')[0].toLowerCase()));
  if (named) {
    const facts = `${named.address} in ${named.city} is a ${named.beds}-bed, ${named.baths}-bath ${TYPE_LABEL[named.type].toLowerCase()} of ${named.sqft.toLocaleString('en-US')} sq ft, listed at ${formatPrice(named.price)}. ${named.description}`;
    return {
      answer: voice === 'luxury' ? facts : `${facts} 🏡`,
      listingIds: [named.id],
      confident: true,
      wantsHuman: false,
    };
  }

  // 1) Listing search ("3-bed homes under $400k in Cary?")
  if (LISTING_WORDS.test(t) || findArea(t)) {
    const area = findArea(t);
    const beds = findBedsInQuestion(t);
    const type = typeFromText(t);
    const amounts = extractAmounts(t);
    const under = /\b(under|below|less than|max|up to|no more than|cheaper than)\b/.test(t);
    const over = /\b(over|above|more than|at least)\b/.test(t);
    const max = amounts.length ? (over ? null : Math.max(...amounts)) : null;
    const min = amounts.length >= 2 ? Math.min(...amounts) : over && amounts.length ? amounts[0] : null;
    const hasCriteria = Boolean(area || beds || type || amounts.length);

    if (hasCriteria) {
      const results = filterListings({
        area,
        minBeds: beds,
        type,
        maxPrice: under || amounts.length >= 2 || (!over && max) ? max : null,
        minPrice: min,
      });
      // "one 3+ bedroom townhome under $400,000 in Cary" / "2 condos in Durham"
      const describe = (n: number) =>
        [
          beds ? `${beds}+ bedroom` : '',
          (type ? TYPE_LABEL[type].toLowerCase() : 'home') + (n === 1 ? '' : 's'),
          max && !over ? `under ${formatPrice(max)}` : '',
          min && over ? `over ${formatPrice(min)}` : '',
          area ? `in ${area}` : '',
        ]
          .filter(Boolean)
          .join(' ');
      const desc = describe(2);

      if (results.length) {
        const n = results.length;
        const count = `${n === 1 ? 'one' : n} ${describe(n)}`;
        const list = join(results.slice(0, 3).map((l) => `${l.address} (${formatPrice(l.price)})`));
        return {
          answer:
            voice === 'luxury'
              ? `We currently have ${count}: ${list}.`
              : `We’ve got ${count} right now 🏡 ${list}.`,
          listingIds: results.slice(0, 3).map((l) => l.id),
          confident: true,
          wantsHuman: false,
        };
      }
      return {
        answer:
          voice === 'luxury'
            ? `We have no ${desc} listed at the moment. New homes come to market weekly, and an agent would be glad to alert you.`
            : `We don’t have any ${desc} listed right now 😕 New homes pop up weekly though — an agent can give you a heads-up!`,
        listingIds: [],
        confident: true,
        wantsHuman: false,
      };
    }

    if (/\b(listings?|homes|houses|for sale|available|what do you have)\b/.test(t)) {
      const prices = LISTINGS.map((l) => l.price);
      return {
        answer:
          voice === 'luxury'
            ? `We currently have ${LISTINGS.length} homes for sale across the Triangle, from ${formatPrice(Math.min(...prices))} to ${formatPrice(Math.max(...prices))}. Here are some highlights.`
            : `We’ve got ${LISTINGS.length} homes for sale right now, from ${formatPrice(Math.min(...prices))} to ${formatPrice(Math.max(...prices))}! Here are a few 👇`,
        listingIds: LISTINGS.filter((l) => l.featured).slice(0, 3).map((l) => l.id),
        confident: true,
        wantsHuman: false,
      };
    }
  }

  // 2) FAQ — best keyword overlap wins.
  let best: { score: number; answer: string } | null = null;
  for (const f of FAQ.faqs) {
    const score = f.keywords.reduce((n, k) => (t.includes(k) ? n + (k.includes(' ') ? 2 : 1) : n), 0);
    if (score > 0 && (!best || score > best.score)) best = { score, answer: f.answer };
  }
  if (best) return { answer: best.answer, listingIds: [], confident: true, wantsHuman: false };

  // 3) Not in our data → say so (the engine logs it for the FAQ backlog).
  return NOT_SURE;
}
