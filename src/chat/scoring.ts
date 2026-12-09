/**
 * Lead scoring rules (kept in one pure function so they're easy to test and tune).
 *
 *  HOT  – buyer: timeline 0–3 months AND (pre-approved OR cash)
 *         seller: listing within 3 months
 *  WARM – timeline 3–6 months, or 0–3 months but not pre-approved
 *  COLD – 6+ months, or just browsing
 *
 * Not in the brief, so documented here: if we don't know the timeline yet but the
 * visitor asked for a human or booked a viewing, they're treated as WARM.
 */
import type { LeadProfile, Score } from '../types';

export function scoreLead(p: Pick<LeadProfile, 'intent' | 'timeline' | 'preApproved' | 'handoffRequested' | 'viewingListingId'>): Score {
  const askedForHuman = p.handoffRequested || Boolean(p.viewingListingId);

  if (p.intent === 'browser') return 'COLD';

  if (p.timeline === '6+ months') return 'COLD';
  if (p.timeline === '3-6 months') return 'WARM';

  if (p.timeline === '0-3 months') {
    if (p.intent === 'seller') return 'HOT';
    return p.preApproved === 'yes' ? 'HOT' : 'WARM';
  }

  // Timeline unknown.
  return askedForHuman ? 'WARM' : 'COLD';
}
