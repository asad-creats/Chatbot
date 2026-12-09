/**
 * Builds the lead record that goes to Google Sheets / Follow Up Boss / admin.
 */
import type { LeadProfile, LeadRecord, TranscriptLine, Voice } from '../types';
import { getListing, formatPrice, TYPE_LABEL } from './knowledge';
import { scoreLead } from './scoring';

const TIMELINE_LABEL: Record<string, string> = {
  '0-3 months': '0–3 months',
  '3-6 months': '3–6 months',
  '6+ months': '6+ months',
};

/**
 * Rule-based one-liner. The server replaces it with an LLM summary when a key
 * is configured; this guarantees every lead has a summary regardless.
 */
export function fallbackSummary(p: LeadProfile): string {
  const viewing = p.viewingListingId ? getListing(p.viewingListingId) : undefined;
  const bits: string[] = [];
  if (p.intent === 'buyer') {
    bits.push(`Buyer${p.area ? ` looking in ${p.area}` : ''}`);
    if (p.budget) bits.push(`budget ${p.budget.replace(/^Up to/, 'up to')}`);
    if (p.beds != null) bits.push(`${p.beds}+ beds`);
    if (p.timeline) bits.push(`moving in ${TIMELINE_LABEL[p.timeline]}`);
    if (p.preApproved) bits.push(p.preApproved === 'yes' ? 'pre-approved/cash' : `pre-approved: ${p.preApproved}`);
  } else if (p.intent === 'seller') {
    bits.push(`Seller of ${p.propertyType ? TYPE_LABEL[p.propertyType]?.toLowerCase() ?? p.propertyType : 'a home'}${p.propertyAddress ? ` at ${p.propertyAddress}` : ''}`);
    if (p.timeline) bits.push(`wants to sell in ${TIMELINE_LABEL[p.timeline]}`);
    if (p.hadValuation) bits.push(`valuation: ${p.hadValuation}`);
  } else if (p.intent === 'browser') {
    bits.push(`Browsing${p.area ? ` ${p.area}` : ''} listings, opted in to new-listing updates`);
  } else {
    bits.push('Visitor');
  }
  if (viewing) bits.push(`wants to view ${viewing.address} (${formatPrice(viewing.price)})`);
  if (p.handoffRequested) bits.push('asked for an agent call');
  return bits.join(', ') + '.';
}

export function transcriptToText(lines: TranscriptLine[]): string {
  return lines
    .map((l) => {
      const time = new Date(l.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      return `[${time}] ${l.role === 'bot' ? 'Bot' : 'Visitor'}: ${l.text}`;
    })
    .join('\n');
}

export function buildLeadRecord(args: {
  conversationId: string;
  profile: LeadProfile;
  lines: TranscriptLine[];
  voice: Voice;
}): LeadRecord {
  const { profile: p } = args;
  const viewing = p.viewingListingId ? getListing(p.viewingListingId) : undefined;
  return {
    id: args.conversationId,
    timestamp: new Date().toISOString(),
    name: p.name,
    phone: p.phone,
    email: p.email,
    intent: p.intent,
    area: p.area,
    budget: p.budget,
    beds: p.beds != null ? `${p.beds}+` : '',
    timeline: p.timeline ? TIMELINE_LABEL[p.timeline] : '',
    preApproved: p.preApproved,
    score: scoreLead(p),
    source: 'Website Chatbot',
    handoffRequested: p.handoffRequested ? 'yes' : 'no',
    summary: fallbackSummary(p),
    transcript: transcriptToText(args.lines),
    propertyAddress: p.propertyAddress,
    propertyType: p.propertyType ? (TYPE_LABEL[p.propertyType] ?? p.propertyType) : '',
    hadValuation: p.hadValuation,
    viewingRequest: viewing ? `${viewing.address}, ${viewing.city} (${viewing.id})` : '',
    voice: args.voice,
  };
}
