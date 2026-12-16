import { describe, expect, it, vi } from 'vitest';
import { ChatEngine } from '../engine';
import type { AnswerResult } from '../api';
import type { LeadRecord } from '../../types';

/** Engine with no delays, no storage and mocked network calls. */
function setup(answer: Partial<AnswerResult> = {}, now = new Date('2026-12-08T15:00:00Z') /* Tue 10am ET */) {
  const submitted: LeadRecord[] = [];
  const ask = vi.fn(async () => ({ answer: 'We are open Mon–Sat 9–6.', listingIds: [], confident: true, wantsHuman: false, ...answer }));
  const engine = new ChatEngine('friendly', {
    typingDelay: () => 0,
    persist: false,
    now: () => now,
    ask,
    submit: async (lead) => {
      submitted.push(lead);
      return { summary: lead.summary, delivery: { sheet: 'sent', crm: 'skipped' } };
    },
  });
  const lastBot = () => {
    const bots = engine.getState().messages.filter((m) => m.role === 'bot' && m.kind !== 'listings');
    return engine.messageText(bots[bots.length - 1]);
  };
  const botTexts = () =>
    engine.getState().messages.filter((m) => m.role === 'bot').map((m) => engine.messageText(m)).join(' | ');
  const click = (label: string) => {
    const reply = engine.quickReplies().find((r) => r.label === label);
    if (!reply) throw new Error(`No button "${label}" in [${engine.quickReplies().map((r) => r.label).join(', ')}]`);
    return engine.choose(reply);
  };
  return { engine, submitted, ask, lastBot, botTexts, click };
}

describe('buyer qualification flow', () => {
  it('qualifies a HOT buyer, shows listings and captures contact', async () => {
    const { engine, submitted, click, lastBot } = setup();
    await engine.start();
    expect(lastBot()).toMatch(/Welcome to Triangle Homes/);
    await click('Buying');
    await click('Cary');
    await engine.send('around 400'); // typed budget
    expect(engine.getState().profile.budget).toBe('Up to $400,000');
    await click('3+');
    await click('0–3 months');
    await click('Yes (pre-approved or cash)');
    const listings = engine.getState().messages.filter((m) => m.kind === 'listings');
    expect(listings.length).toBe(1);
    await engine.send('Jordan Lee');
    await engine.send('919 555 0142');
    await click('Skip');
    expect(engine.getState().step).toBe('done');
    // Saved once before the optional email question, then again (same id) after it.
    expect(submitted).toHaveLength(2);
    expect(new Set(submitted.map((l) => l.id)).size).toBe(1);
    expect(submitted.at(-1)).toMatchObject({ name: 'Jordan Lee', phone: '(919) 555-0142', score: 'HOT', intent: 'buyer', area: 'Cary' });
    expect(lastBot()).toMatch(/reach out shortly/);
  });

  it('answers a free-text question mid-flow, then returns to the same step', async () => {
    const { engine, click, ask, lastBot } = setup();
    await engine.start();
    await click('Buying');
    await click('Raleigh');
    await engine.send('What are your office hours?');
    expect(ask).toHaveBeenCalledOnce();
    expect(engine.getState().step).toBe('buyer_budget');
    expect(lastBot()).toMatch(/Back to it/);
    expect(engine.quickReplies().map((r) => r.label)).toContain('$300–500k');
  });

  it('takes a home-search question as the answer to "buying or selling?"', async () => {
    const { engine, ask, lastBot } = setup();
    await engine.start();
    await engine.send('Do you have any 3 bed homes in Cary under 450k? Also what is your commission?');
    expect(ask).toHaveBeenCalledOnce();
    const p = engine.getState().profile;
    expect(p.intent).toBe('buyer');
    expect(p.area).toBe('Cary');
    expect(lastBot()).not.toMatch(/buying, selling, or just browsing/);
    expect(engine.getState().step).not.toBe('intent');
  });

  it('still asks "buying or selling?" after a question that does not say', async () => {
    const { engine, lastBot } = setup();
    await engine.start();
    await engine.send('What are your office hours?');
    expect(engine.getState().step).toBe('intent');
    expect(lastBot()).toMatch(/buying, selling, or just browsing/);
  });

  it('does not take a personal remark as the area, and asks again', async () => {
    const { engine, click, ask, botTexts } = setup({ answer: "I'm so sorry to hear that. I hope she feels better soon." });
    await engine.start();
    await click('Buying');
    await engine.send('my mom is sick');
    expect(ask).toHaveBeenCalledOnce();
    expect(engine.getState().profile.area).toBeFalsy();
    expect(engine.getState().step).toBe('buyer_area');
    expect(botTexts()).not.toMatch(/My Mom Is Sick/);
    expect(botTexts()).toMatch(/sorry to hear/);
    expect(engine.quickReplies().map((r) => r.label)).toContain('Cary');
    // A real town outside the core areas is still accepted.
    await engine.send('Chapel Hill');
    expect(engine.getState().profile.area).toBe('Chapel Hill');
    expect(engine.getState().step).toBe('buyer_budget');
  });

  it('picks up several answers from one message and skips those questions', async () => {
    const { engine, ask, lastBot } = setup();
    await engine.start();
    await engine.send('I want to buy a 3 bed house in Raleigh under 500k');
    expect(ask).not.toHaveBeenCalled();
    expect(engine.getState().profile).toMatchObject({ intent: 'buyer', area: 'Raleigh', beds: 3, budget: 'Up to $500,000' });
    expect(engine.getState().step).toBe('buyer_timeline');
    expect(lastBot()).toMatch(/When are you hoping to move/);
  });

  it('replies to small talk without the LLM and asks again', async () => {
    const { engine, click, ask, botTexts } = setup();
    await engine.start();
    await engine.send('hi');
    await click('Buying');
    await engine.send('thanks');
    expect(ask).not.toHaveBeenCalled();
    expect(botTexts()).toMatch(/Hi there!.*So — buying, selling.*You’re welcome!.*Which area are you looking in\? 🏡/);
    expect(botTexts()).not.toMatch(/guess/);
  });

  it('does not take random words as a town, but accepts nearby towns', async () => {
    const { engine, click, botTexts } = setup();
    await engine.start();
    await click('Buying');
    await engine.send('two');
    expect(engine.getState().step).toBe('buyer_area');
    expect(botTexts()).toMatch(/don’t know that town/);
    await engine.send('fuquay varina');
    expect(engine.getState().profile.area).toBe('Fuquay-Varina');
    expect(engine.getState().step).toBe('buyer_budget');
  });

  it('shows each button once when the conversation is finished', async () => {
    const { engine, click } = setup({ answer: '', confident: false });
    await engine.start();
    await click('Just browsing');
    await click('Anywhere');
    await click('No thanks');
    await engine.send('do you have a pool?');
    const labels = engine.quickReplies().map((r) => r.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('accepts a name that starts with a question word', async () => {
    const { engine, ask } = setup();
    await engine.start();
    await engine.talkToAgent();
    await engine.send('Will Mayfield');
    expect(ask).not.toHaveBeenCalled();
    expect(engine.getState().profile.name).toBe('Will Mayfield');
    expect(engine.getState().step).toBe('contact_phone');
  });

  it('logs unanswered questions and offers a human', async () => {
    const { engine, click } = setup({ answer: '', confident: false });
    await engine.start();
    await click('Buying');
    await engine.send('Do you allow pets in the condos?');
    expect(engine.quickReplies()[0].label).toBe('Talk to an agent');
    expect(engine.getState().step).toBe('buyer_area');
  });
});

describe('human handoff', () => {
  it('captures name + phone before handing off, then offers to resume', async () => {
    const { engine, submitted, click, lastBot, botTexts } = setup();
    await engine.start();
    await click('Buying');
    await engine.send('can I talk to a real person');
    expect(engine.getState().step).toBe('contact_name');
    await engine.send('Sam Patel');
    await engine.send('(984) 555-0177');
    expect(botTexts()).toMatch(/call you shortly at \(984\) 555-0177/);
    expect(lastBot()).toMatch(/keep going/);
    expect(submitted.at(-1)?.handoffRequested).toBe('yes');
    await click('Continue');
    expect(engine.getState().step).toBe('buyer_area');
  });

  it('promises "first thing tomorrow" outside office hours', async () => {
    const { engine, botTexts } = setup({}, new Date('2026-12-09T02:00:00Z')); // Tue 9pm ET
    await engine.start();
    await engine.talkToAgent();
    await engine.send('Alex Kim');
    await engine.send('9195550111');
    expect(botTexts()).toMatch(/first thing tomorrow/);
  });

  it('does not hand off for "buyer agent fees" questions', async () => {
    const { engine, ask } = setup();
    await engine.start();
    await engine.send('What are your buyer agent fees?');
    expect(ask).toHaveBeenCalledOnce();
    expect(engine.getState().step).toBe('intent');
  });
});

describe('seller and viewing flows', () => {
  it('scores a seller listing within 3 months as HOT', async () => {
    const { engine, submitted, click } = setup();
    await engine.start();
    await click('Selling');
    await engine.send('12 Oak Street, Apex');
    await click('Townhome');
    await click('0–3 months');
    await click('No — I’d like one');
    await engine.send('Pat Rivera');
    await engine.send('919-555-0100');
    await engine.send('pat@example.com');
    expect(submitted.at(-1)).toMatchObject({ intent: 'seller', score: 'HOT', area: 'Apex', email: 'pat@example.com' });
  });

  it('saves a seller who leaves at the optional email question', async () => {
    const { engine, submitted, click } = setup();
    await engine.start();
    await click('Selling');
    await engine.send('12 Oak Street, Apex');
    await click('Condo');
    await click('3–6 months');
    await click('Not yet');
    await engine.send('Pat Rivera');
    await engine.send('919-555-0100');
    expect(engine.getState().step).toBe('contact_email');
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toMatchObject({
      intent: 'seller',
      name: 'Pat Rivera',
      phone: '(919) 555-0100',
      propertyAddress: '12 Oak Street, Apex',
      propertyType: 'Condo',
      timeline: '3–6 months',
      hadValuation: 'No',
      email: '',
    });
  });

  it('sends the email update only after the first save has finished', async () => {
    const done: string[] = [];
    let first = true;
    const engine = new ChatEngine('friendly', {
      typingDelay: () => 0,
      persist: false,
      now: () => new Date('2026-12-08T15:00:00Z'),
      ask: async () => ({ answer: 'ok', listingIds: [], confident: true, wantsHuman: false }),
      submit: async (lead) => {
        const slow = first;
        first = false;
        if (slow) await new Promise((r) => setTimeout(r, 30)); // first send is slow
        done.push(lead.email || '(no email)');
        return { summary: lead.summary, delivery: { sheet: 'sent', crm: 'skipped' } };
      },
    });
    await engine.start();
    await engine.send('Selling');
    await engine.send('12 Oak Street, Apex');
    await engine.send('Condo');
    await engine.send('3-6 months');
    await engine.send('no');
    await engine.send('Pat Rivera');
    await engine.send('919-555-0100');
    await engine.send('pat@example.com');
    await new Promise((r) => setTimeout(r, 60));
    expect(done.join(',')).toBe('(no email),pat@example.com');
  });

  it('books a viewing from a listing card', async () => {
    const { engine, submitted, lastBot } = setup();
    await engine.bookViewing('th-103');
    expect(lastBot()).toMatch(/118 Maple Crest Ct/);
    await engine.send('Chris Doe');
    await engine.send('919-555-0123');
    expect(submitted.at(-1)?.viewingRequest).toMatch(/118 Maple Crest Ct/);
    expect(submitted.at(-1)?.score).toBe('WARM');
  });

  it('does not ask for a phone number given together with the name', async () => {
    const { engine, submitted, botTexts } = setup();
    await engine.bookViewing('th-103');
    await engine.send('Ana Ruiz, 919-555-0111');
    expect(engine.getState().profile).toMatchObject({ name: 'Ana Ruiz', phone: '(919) 555-0111' });
    expect(botTexts()).not.toMatch(/What number should we call/);
    expect(submitted.at(-1)).toMatchObject({ name: 'Ana Ruiz', phone: '(919) 555-0111' });
    expect(submitted.at(-1)?.viewingRequest).toMatch(/118 Maple Crest Ct/);
  });

  it('reuses a number typed earlier in the chat for a later viewing', async () => {
    const { engine, click, botTexts } = setup();
    await engine.start();
    await click('Buying');
    await engine.send('you can reach me at (919) 555-0111');
    await engine.bookViewing('th-105');
    await engine.send('Ana Ruiz');
    expect(botTexts()).not.toMatch(/What number should we call/);
    expect(botTexts()).toMatch(/booked in!.*\(919\) 555-0111.*2715 Beaver Pond Ln/);
  });

  it('notes a bare number typed at another question instead of reading it as a budget', async () => {
    const { engine, click, lastBot } = setup();
    await engine.start();
    await click('Buying');
    await click('Cary');
    await engine.send('9195550111');
    expect(engine.getState().profile).toMatchObject({ phone: '(919) 555-0111', budget: '' });
    expect(engine.getState().step).toBe('buyer_budget');
    expect(lastBot()).toMatch(/budget/);
  });

  it('asks for the phone once across a handoff and a viewing', async () => {
    const { engine, click, botTexts } = setup();
    await engine.talkToAgent();
    await engine.send('Ana Ruiz');
    await engine.send('919 555 0111');
    await click('Continue');
    await engine.bookViewing('th-104');
    const phoneQuestions = botTexts().split(' | ').filter((t) => /number should (they|we) call|best number/.test(t));
    expect(phoneQuestions).toHaveLength(1);
    expect(botTexts()).toMatch(/booked in!.*904 Laurel Bluff Dr/);
  });

  it('redacts sensitive data and re-asks', async () => {
    const { engine, click } = setup();
    await engine.start();
    await click('Buying');
    await engine.send('my ssn is 123-45-6789');
    const userMsgs = engine.getState().messages.filter((m) => m.role === 'user');
    expect(engine.messageText(userMsgs.at(-1)!)).not.toMatch(/6789/);
    expect(engine.getState().step).toBe('buyer_area');
  });
});
