import { describe, expect, it } from 'vitest';
import {
  extractAmounts,
  findEmail,
  findNearbyTown,
  findPhone,
  smallTalk,
  withoutContactDetails,
  looksLikePlaceName,
  looksLikeQuestion,
  parseBeds,
  parseBudget,
  parseEmail,
  parseName,
  parsePhone,
  parsePreApproval,
  parseTimeline,
} from '../parsers';
import { wantsHuman } from '../handoff';
import { redactSensitive } from '../sensitive';
import { scoreLead } from '../scoring';
import { matchListings } from '../matching';
import { localAnswer } from '../localAnswer';

describe('budget parsing', () => {
  it.each([
    ['400k', 400_000],
    ['$400,000', 400_000],
    ['around 400', 400_000],
    ['1.2m', 1_200_000],
    ['maybe $375k?', 375_000],
  ])('%s → %d', (input, expected) => {
    expect(extractAmounts(input)).toContain(expected);
  });

  it('maps typed amounts to the right bucket', () => {
    const r = parseBudget('around 400');
    expect(r.ok && r.value.bucket).toBe('$300–500k');
  });

  it('understands ranges and bucket labels', () => {
    const range = parseBudget('350-450k');
    expect(range.ok && [range.value.min, range.value.max]).toEqual([350_000, 450_000]);
    const bucket = parseBudget('$750k+');
    expect(bucket.ok && bucket.value.min).toBe(750_000);
  });

  it('ignores small numbers that are not prices', () => {
    expect(extractAmounts('3 beds in 2 months')).toEqual([]);
  });
});

describe('other answers', () => {
  it('parses beds, timeline and pre-approval', () => {
    expect(parseBeds('3+')).toEqual({ ok: true, value: 3 });
    expect(parseBeds('three bedrooms')).toEqual({ ok: true, value: 3 });
    expect(parseTimeline('asap')).toEqual({ ok: true, value: '0-3 months' });
    expect(parseTimeline('in 5 months')).toEqual({ ok: true, value: '3-6 months' });
    expect(parsePreApproval('paying cash')).toEqual({ ok: true, value: 'yes' });
    expect(parsePreApproval("I'm not pre-approved yet")).toEqual({ ok: true, value: 'no' });
  });

  it('validates contact details', () => {
    expect(parsePhone('919.555.0142')).toEqual({ ok: true, value: '(919) 555-0142' });
    expect(parsePhone('+1 (984) 555-0199')).toEqual({ ok: true, value: '(984) 555-0199' });
    expect(parsePhone('555-0142').ok).toBe(false);
    expect(parsePhone('1231231234')).toEqual({ ok: true, value: '(123) 123-1234' });
    expect(parsePhone('000 000 0000').ok).toBe(false);
    expect(parseEmail('Jordan@Example.com')).toEqual({ ok: true, value: 'jordan@example.com' });
    expect(parseEmail('jordan@example').ok).toBe(false);
    expect(parseName("hi, I'm jordan lee")).toEqual({ ok: true, value: 'Jordan Lee' });
    expect(parseName('what are your hours?').ok).toBe(false);
    expect(parseName('my mom is sick').ok).toBe(false);
    expect(parseName('Will Mayfield').ok).toBe(true);
  });

  it('understands everyday timeline and pre-approval answers', () => {
    expect(parseTimeline('in a couple months')).toEqual({ ok: true, value: '0-3 months' });
    expect(parseTimeline('few months')).toEqual({ ok: true, value: '0-3 months' });
    expect(parseTimeline('in about six months')).toEqual({ ok: true, value: '3-6 months' });
    expect(parseTimeline('maybe in a year')).toEqual({ ok: true, value: '6+ months' });
    expect(parseTimeline('summer').ok).toBe(true);
    expect(parsePreApproval('working on it')).toEqual({ ok: true, value: 'no' });
  });

  it('finds contact details inside a message', () => {
    expect(findPhone('call me at 919-555-0111 after 5')).toBe('(919) 555-0111');
    expect(findPhone('+1 (919) 555 0111')).toBe('(919) 555-0111');
    expect(findPhone('budget is $450,000')).toBeNull();
    expect(findEmail('Ana, ana.ruiz@example.com')).toBe('ana.ruiz@example.com');
    expect(withoutContactDetails('Ana Ruiz, 919-555-0111')).toBe('Ana Ruiz');
    expect(withoutContactDetails('Mary-Jane Lee - my number is 9195550111')).toBe('Mary-Jane Lee');
  });

  it('recognises small talk and nearby towns', () => {
    expect(smallTalk('Hi!')).toBe('hello');
    expect(smallTalk('thank you so much')).toBe('thanks');
    expect(smallTalk('bye')).toBe('bye');
    expect(smallTalk('ok')).toBe('ack');
    expect(smallTalk('Cary')).toBeNull();
    expect(parseName('bye').ok).toBe(false);
    expect(findNearbyTown('chapel hill')).toBe('Chapel Hill');
    expect(findNearbyTown('Greenville, NC')).toBe('Greenville');
    expect(findNearbyTown('two')).toBeNull();
  });

  it('tells place names from sentences', () => {
    for (const place of ['Chapel Hill', 'Holly Springs', 'Fuquay-Varina', 'Garner', "Coeur d'Alene"]) {
      expect(looksLikePlaceName(place), place).toBe(true);
    }
    for (const text of ['my mom is sick', 'i dont know', 'lol', 'hello there', 'its for my son']) {
      expect(looksLikePlaceName(text), text).toBe(false);
    }
  });

  it('spots questions', () => {
    expect(looksLikeQuestion('Do you have 3-bed homes under $400k in Cary')).toBe(true);
    expect(looksLikeQuestion('400k')).toBe(false);
  });
});

describe('handoff detection', () => {
  it.each(['Can I talk to a real person?', 'human', 'please call me', 'I want to speak to an agent'])(
    'triggers on "%s"',
    (t) => expect(wantsHuman(t)).toBe(true),
  );
  // Refinement from conversation data: FAQ questions mentioning "agent" must NOT hand off.
  it.each(['What are your buyer agent fees?', 'How much is the agent commission?'])('does not trigger on "%s"', (t) =>
    expect(wantsHuman(t)).toBe(false),
  );
});

describe('sensitive data guardrail', () => {
  it('redacts SSNs and card numbers but not phone numbers', () => {
    expect(redactSensitive('my ssn is 123-45-6789').found).toBe(true);
    expect(redactSensitive('card 4111 1111 1111 1111').text).toContain('[card number removed]');
    expect(redactSensitive('call me at 919-555-0142').found).toBe(false);
  });
});

describe('lead scoring', () => {
  const base = { handoffRequested: false, viewingListingId: '' };
  it('follows the brief', () => {
    expect(scoreLead({ ...base, intent: 'buyer', timeline: '0-3 months', preApproved: 'yes' })).toBe('HOT');
    expect(scoreLead({ ...base, intent: 'buyer', timeline: '0-3 months', preApproved: 'no' })).toBe('WARM');
    expect(scoreLead({ ...base, intent: 'buyer', timeline: '3-6 months', preApproved: 'yes' })).toBe('WARM');
    expect(scoreLead({ ...base, intent: 'buyer', timeline: '6+ months', preApproved: 'yes' })).toBe('COLD');
    expect(scoreLead({ ...base, intent: 'seller', timeline: '0-3 months', preApproved: '' })).toBe('HOT');
    expect(scoreLead({ ...base, intent: 'browser', timeline: '', preApproved: '' })).toBe('COLD');
  });
});

describe('grounded answers', () => {
  it('matches buyers only to real listings', () => {
    const r = matchListings({ area: 'Cary', maxPrice: 400_000, minBeds: 3 });
    expect(r.listings[0].id).toBe('th-103');
    expect(r.exactCount).toBe(1);
  });

  it('answers the sample question from listings.json offline', () => {
    const a = localAnswer('Do you have 3-bed homes under $400k in Cary?', 'friendly');
    expect(a.confident).toBe(true);
    expect(a.listingIds).toEqual(['th-103']);
  });

  it('answers FAQ questions and admits unknowns', () => {
    expect(localAnswer('What are your buyer agent fees?', 'luxury').answer).toMatch(/2\.5%/);
    expect(localAnswer('Do you manage rentals?', 'luxury').confident).toBe(false);
    // Mentions "condos" but asks about something the data doesn't cover.
    expect(localAnswer('Do you allow pets in the condos?', 'friendly').confident).toBe(false);
    expect(localAnswer('What are the HOA fees for the Cary townhome?', 'friendly').confident).toBe(false);
  });
});
