/**
 * Shared domain types for the Triangle Homes demo.
 * (The serverless function in /api keeps its own copy of the lead shape so
 * it can be deployed without bundling client code.)
 */

export type PropertyType = 'single-family' | 'townhome' | 'condo';

export interface Listing {
  id: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  price: number;
  beds: number;
  baths: number;
  sqft: number;
  type: PropertyType;
  yearBuilt: number;
  description: string;
  image: string;
  featured: boolean;
}

export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
  keywords: string[];
}

export interface AgencyInfo {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  timezone: string;
  officeHours: { summary: string; days: number[]; open: number; close: number };
  areasServed: string[];
}

export interface FaqData {
  agency: AgencyInfo;
  faqs: FaqEntry[];
}

/** Brand voices the widget can switch between. */
export type Voice = 'luxury' | 'friendly';

export type Intent = 'buyer' | 'seller' | 'browser' | 'unknown';
export type Score = 'HOT' | 'WARM' | 'COLD';
export type Timeline = '0-3 months' | '3-6 months' | '6+ months';
export type PreApproval = 'yes' | 'no' | 'not sure';
export type BudgetBucket = 'Under $300k' | '$300–500k' | '$500–750k' | '$750k+';

/** Everything the bot learns about the visitor while qualifying them. */
export interface LeadProfile {
  intent: Intent;
  area: string;
  budget: string; // human-readable, e.g. "$300–500k" or "$400,000"
  budgetMin: number | null;
  budgetMax: number | null;
  beds: number | null;
  timeline: Timeline | '';
  preApproved: PreApproval | '';
  propertyAddress: string;
  propertyType: string;
  hadValuation: string;
  viewingListingId: string;
  name: string;
  phone: string;
  email: string;
  emailAsked: boolean;
  handoffRequested: boolean;
}

export type DeliveryStatus = 'sent' | 'skipped' | 'error' | 'local-only' | 'seeded';

/** The record sent to Google Sheets / the CRM and shown in /admin. */
export interface LeadRecord {
  id: string; // = conversation id, used for upserts
  timestamp: string; // ISO 8601
  name: string;
  phone: string;
  email: string;
  intent: Intent;
  area: string;
  budget: string;
  beds: string;
  timeline: string;
  preApproved: string;
  score: Score;
  source: 'Website Chatbot';
  handoffRequested: 'yes' | 'no';
  summary: string;
  transcript: string;
  // Extra context columns (appended after the core columns in the sheet)
  propertyAddress: string;
  propertyType: string;
  hadValuation: string;
  viewingRequest: string;
  voice: Voice;
  delivery?: { sheet: DeliveryStatus; crm: DeliveryStatus; at: string };
}

/** A line in a stored transcript. */
export interface TranscriptLine {
  role: 'bot' | 'user';
  text: string;
  at: string; // ISO
}

/** One chat session, stored for the funnel / transcript views. */
export interface ConversationRecord {
  id: string;
  startedAt: string;
  updatedAt: string;
  voice: Voice;
  intent: Intent;
  /** Flow steps the visitor answered, in order (drives the funnel). */
  steps: string[];
  contactCaptured: boolean;
  leadId: string | null;
  lines: TranscriptLine[];
}

/** A free-text question the bot could not answer from its knowledge. */
export interface UnansweredQuestion {
  id: string;
  question: string;
  at: string;
  conversationId: string;
}
