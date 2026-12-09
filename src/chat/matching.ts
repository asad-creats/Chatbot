/**
 * Matches a qualified buyer to real listings. If nothing fits exactly we relax
 * the criteria step by step (area → price → beds) and say so, rather than
 * pretending a near-miss is a perfect match.
 */
import type { Listing } from '../types';
import { LISTINGS } from './knowledge';

export interface Criteria {
  area?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  minBeds?: number | null;
  type?: string | null;
}

export interface MatchResult {
  listings: Listing[];
  /** How many of `listings` meet every criterion (they come first). */
  exactCount: number;
}

export function filterListings(c: Criteria, pool: Listing[] = LISTINGS): Listing[] {
  return pool.filter(
    (l) =>
      (!c.area || l.city.toLowerCase() === c.area.toLowerCase()) &&
      (c.minPrice == null || l.price >= c.minPrice) &&
      (c.maxPrice == null || l.price <= c.maxPrice) &&
      (c.minBeds == null || l.beds >= c.minBeds) &&
      (!c.type || l.type === c.type),
  );
}

/** Closest to ~90% of the max budget first (best use of the budget). */
function rank(listings: Listing[], c: Criteria): Listing[] {
  const target = c.maxPrice && Number.isFinite(c.maxPrice) ? c.maxPrice * 0.9 : (c.minPrice ?? 500_000);
  return [...listings].sort((a, b) => Math.abs(a.price - target) - Math.abs(b.price - target));
}

export function matchListings(c: Criteria, limit = 3, minResults = 2): MatchResult {
  const exact = filterListings(c);
  if (exact.length >= minResults) {
    const listings = rank(exact, c).slice(0, limit);
    return { listings, exactCount: listings.length };
  }

  // Relaxation ladder — each step widens the search a little more.
  const widen = (n: number | null | undefined, f: number) => (n == null || !Number.isFinite(n) ? n : n * f);
  const ladder: Criteria[] = [
    { ...c, minPrice: widen(c.minPrice, 0.85), maxPrice: widen(c.maxPrice, 1.15) },
    { ...c, area: null },
    { ...c, area: null, minPrice: widen(c.minPrice, 0.85), maxPrice: widen(c.maxPrice, 1.15) },
    { ...c, area: null, minPrice: null, maxPrice: widen(c.maxPrice, 1.25), minBeds: c.minBeds ? c.minBeds - 1 : null },
  ];
  const seen = new Map(exact.map((l) => [l.id, l]));
  for (const step of ladder) {
    for (const l of rank(filterListings(step), c)) if (!seen.has(l.id)) seen.set(l.id, l);
    if (seen.size >= minResults) break;
  }
  // Exact matches stay first, then the closest relaxed matches.
  const ordered = [...rank(exact, c), ...[...seen.values()].filter((l) => !exact.includes(l))];
  return { listings: ordered.slice(0, limit), exactCount: Math.min(exact.length, limit) };
}

/** Listings in a city, for sellers ("homes we're marketing near you"). */
export function listingsInArea(area: string, limit = 2): Listing[] {
  return LISTINGS.filter((l) => l.city.toLowerCase() === area.toLowerCase()).slice(0, limit);
}

export const featuredListings = (limit = 3) => LISTINGS.filter((l) => l.featured).slice(0, limit);
