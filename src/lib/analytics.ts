/**
 * Funnel + drop-off maths for /admin — the "test and refine" loop.
 * A step only counts if the visitor also passed every earlier step, so the
 * funnel is always monotonic and drop-off is attributable to one question.
 */
import type { ConversationRecord, Intent } from '../types';

export type Segment = 'all' | 'buyer' | 'seller' | 'browser';

export interface FunnelStep {
  id: string;
  label: string;
  hint?: string;
  count: number;
  /** % of the previous step lost here (null for the first step). */
  dropOff: number | null;
  /** % of the first step still here. */
  ofStart: number;
}

const QUALIFIER: Record<Exclude<Segment, 'all'>, { step: string; label: string }> = {
  buyer: { step: 'buyer_budget', label: 'Budget answered' },
  seller: { step: 'seller_timeline', label: 'Timeline answered' },
  browser: { step: 'browse_area', label: 'Area picked' },
};

function build(rows: { id: string; label: string; hint?: string; count: number }[]): FunnelStep[] {
  const start = rows[0]?.count || 0;
  return rows.map((r, i) => {
    const prev = i > 0 ? rows[i - 1].count : null;
    return {
      ...r,
      dropOff: prev == null ? null : prev === 0 ? 0 : Math.round((1 - r.count / prev) * 100),
      ofStart: start ? Math.round((r.count / start) * 100) : 0,
    };
  });
}

/** Headline funnel: chats started → intent chosen → budget answered → contact captured. */
export function headlineFunnel(convos: ConversationRecord[], segment: Segment): FunnelStep[] {
  const pool = segment === 'all' ? convos : convos.filter((c) => c.intent === segment);
  const chose = pool.filter((c) => c.steps.includes('intent'));
  const qualified = chose.filter((c) =>
    segment === 'all'
      ? (c.intent !== 'unknown' && c.steps.includes(QUALIFIER[c.intent as Exclude<Intent, 'unknown'>].step))
      : c.steps.includes(QUALIFIER[segment].step),
  );
  const contact = qualified.filter((c) => c.contactCaptured);
  return build([
    { id: 'started', label: 'Chats started', count: pool.length },
    { id: 'intent', label: 'Intent chosen', count: chose.length },
    {
      id: 'qualified',
      label: segment === 'all' ? 'Budget answered' : QUALIFIER[segment].label,
      hint: segment === 'all' ? 'Budget for buyers · timeline for sellers · area for browsers' : undefined,
      count: qualified.length,
    },
    { id: 'contact', label: 'Contact captured', count: contact.length },
  ]);
}

const PATHS = {
  buyer: [
    ['intent', 'Buying / selling / browsing'],
    ['buyer_area', 'Which area?'],
    ['buyer_budget', 'What’s your budget?'],
    ['buyer_beds', 'How many bedrooms?'],
    ['buyer_timeline', 'When are you moving?'],
    ['buyer_preapproved', 'Pre-approved or cash?'],
    ['contact_name', 'Name'],
    ['contact_phone', 'Phone number'],
  ],
  seller: [
    ['intent', 'Buying / selling / browsing'],
    ['seller_address', 'Property address'],
    ['seller_type', 'Property type'],
    ['seller_timeline', 'When are you selling?'],
    ['seller_valuation', 'Had a valuation?'],
    ['contact_name', 'Name'],
    ['contact_phone', 'Phone number'],
  ],
} as const;

/** Question-by-question drop-off for one path; flags the weakest question. */
export function questionDropOff(convos: ConversationRecord[], path: 'buyer' | 'seller') {
  const pool = convos.filter((c) => c.intent === path);
  const steps = PATHS[path];
  const rows = steps.map(([id, label], i) => ({
    id,
    label,
    count: pool.filter((c) => steps.slice(0, i + 1).every(([s]) => c.steps.includes(s))).length,
  }));
  const funnel = build(rows);
  const weakest = funnel
    .filter((s) => s.dropOff != null)
    .reduce<FunnelStep | null>((w, s) => (!w || (s.dropOff ?? 0) > (w.dropOff ?? 0) ? s : w), null);
  return { steps: funnel, weakestId: weakest && (weakest.dropOff ?? 0) > 0 ? weakest.id : null };
}

/** Groups near-identical questions so repeated gaps float to the top. */
export function groupQuestions(qs: { question: string; at: string }[]) {
  const map = new Map<string, { question: string; count: number; last: string }>();
  for (const q of qs) {
    const key = q.question.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
    const g = map.get(key);
    if (g) {
      g.count += 1;
      if (q.at > g.last) g.last = q.at;
    } else map.set(key, { question: q.question, count: 1, last: q.at });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}
