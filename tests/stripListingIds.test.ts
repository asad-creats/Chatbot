import { describe, expect, it } from 'vitest';
import { stripListingIds } from '../api/chat';
import { LISTING_IDS } from '../api/_lib/knowledge';

describe('stripListingIds', () => {
  const id = [...LISTING_IDS][0];
  it('removes an id in brackets and keeps the sentence tidy', () => {
    expect(stripListingIds(`We have a 3-bed townhome in Cary for $389,000 (${id}). Fees are negotiable.`))
      .toBe('We have a 3-bed townhome in Cary for $389,000. Fees are negotiable.');
  });
  it('removes a bare id', () => {
    expect(stripListingIds(`Listing ${id} fits your budget.`)).not.toContain(id);
  });
  it('leaves normal text alone', () => {
    expect(stripListingIds('Open Mon–Sat, 9am–6pm.')).toBe('Open Mon–Sat, 9am–6pm.');
  });
});
