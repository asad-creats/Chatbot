/**
 * The bot's single source of truth: agency listings + FAQ.
 * Everything the bot says about homes or the agency must come from here.
 */
import listingsJson from '../data/listings.json';
import faqJson from '../data/faq.json';
import type { FaqData, Listing } from '../types';

export const LISTINGS = listingsJson as Listing[];
export const FAQ = faqJson as FaqData;
export const AGENCY = FAQ.agency;
export const AREAS = AGENCY.areasServed;

export const getListing = (id: string) => LISTINGS.find((l) => l.id === id);

export const formatPrice = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export const TYPE_LABEL: Record<string, string> = {
  'single-family': 'Single-family',
  townhome: 'Townhome',
  condo: 'Condo',
};
