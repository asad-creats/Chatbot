/**
 * Tests for the serverless function with the LLM, Google Sheet and
 * Follow Up Boss all mocked at the fetch level.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../api/chat';
import { hasUngroundedPrices } from '../api/_lib/knowledge';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let llmReply = '';
let rateLimitCalls = 0;
let failedGeneration = '';

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('/chat/completions')) {
        if (rateLimitCalls > 0) {
          rateLimitCalls--;
          return new Response('{"error":{"message":"Rate limit reached. Please try again in 0.05s."}}', { status: 429 });
        }
        if (failedGeneration) {
          const body = { error: { code: 'json_validate_failed', failed_generation: failedGeneration } };
          failedGeneration = '';
          return new Response(JSON.stringify(body), { status: 400 });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: llmReply } }] }), { status: 200 });
      }
      if (url.includes('script.google.com')) return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (url.includes('followupboss.com')) return new Response('{}', { status: 201 });
      return new Response('not found', { status: 404 });
    }),
  );
  process.env.GROQ_API_KEY = 'test-key';
  process.env.SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';
  process.env.FUB_API_KEY = 'fub-test';
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GROQ_API_KEY;
  delete process.env.SHEET_WEBHOOK_URL;
  delete process.env.FUB_API_KEY;
});

const post = (body: unknown) =>
  POST(new Request('http://x/api/chat', { method: 'POST', body: JSON.stringify(body) })).then((r) => r.json());

describe('GET /api/chat', () => {
  it('reports configured integrations without leaking keys', async () => {
    const body = await GET().json();
    expect(body).toMatchObject({ llm: true, provider: 'groq', model: 'openai/gpt-oss-120b', sheet: true, crm: true });
    expect(JSON.stringify(body)).not.toContain('test-key');
  });
});

describe('answer action', () => {
  it('calls Groq in JSON mode and drops listing ids that do not exist', async () => {
    llmReply = JSON.stringify({
      answer: 'Yes — 118 Maple Crest Ct in Cary is a 3-bed townhome at $389,000.',
      listingIds: ['th-103', 'th-999'],
      confident: true,
      wantsHuman: false,
    });
    const res = await post({ action: 'answer', question: 'Do you have 3-bed homes under $400k in Cary?', voice: 'friendly' });
    expect(res).toMatchObject({ confident: true, listingIds: ['th-103'] });
    const sent = JSON.parse(calls[0].init.body as string);
    expect(sent.model).toBe('openai/gpt-oss-120b');
    expect(sent.reasoning_effort).toBe('low');
    expect(sent.response_format).toEqual({ type: 'json_object' });
    expect(sent.messages[0].content).toContain('FRIENDLY voice');
  });

  it('blocks answers with invented prices', async () => {
    llmReply = JSON.stringify({ answer: 'The HOA fee is $1,250 a year.', listingIds: [], confident: true, wantsHuman: false });
    const res = await post({ action: 'answer', question: 'What is the HOA fee?', voice: 'luxury' });
    expect(res).toMatchObject({ answer: '', confident: false });
  });

  it('switches to the fallback model when rate-limited', async () => {
    rateLimitCalls = 1;
    llmReply = JSON.stringify({ answer: 'We are open Monday to Saturday.', listingIds: [], confident: true, wantsHuman: false });
    const res = await post({ action: 'answer', question: 'hours?', voice: 'friendly' });
    expect(res.answer).toBe('We are open Monday to Saturday.');
    const models = calls.filter((c) => c.url.includes('/chat/completions')).map((c) => JSON.parse(String(c.init.body)).model);
    expect(models).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
  });

  it('waits briefly and retries when both models are rate-limited', async () => {
    rateLimitCalls = 2;
    llmReply = JSON.stringify({ answer: 'We are open Monday to Saturday.', listingIds: [], confident: true, wantsHuman: false });
    const res = await post({ action: 'answer', question: 'hours?', voice: 'friendly' });
    expect(res.answer).toBe('We are open Monday to Saturday.');
    expect(calls.filter((c) => c.url.includes('/chat/completions'))).toHaveLength(3);
  });

  it('uses a plain-text reply when the model skips the JSON', async () => {
    failedGeneration = 'I’m so sorry to hear that.';
    const res = await post({ action: 'answer', question: 'my mom is sick', voice: 'friendly' });
    expect(res).toMatchObject({ answer: 'I’m so sorry to hear that.', confident: true, listingIds: [] });
  });

  it('tells the widget to answer offline when no key is set', async () => {
    delete process.env.GROQ_API_KEY;
    expect(await post({ action: 'answer', question: 'hi' })).toMatchObject({ offline: true });
  });
});

describe('lead action', () => {
  const lead = {
    id: 'c_test',
    name: 'Jordan Lee',
    phone: '(919) 555-0142',
    email: 'jordan@example.com',
    intent: 'buyer',
    area: 'Cary',
    budget: '$300–500k',
    score: 'HOT',
    handoffRequested: 'yes',
    summary: 'fallback summary',
    transcript: '[3:00 PM] Visitor: my ssn is 123-45-6789',
  };

  it('summarises with the LLM, then posts to the Sheet and Follow Up Boss', async () => {
    llmReply = 'Pre-approved buyer wants a Cary home at $300–500k and asked for a call.';
    const res = await post({ action: 'lead', lead });
    expect(res).toEqual({ summary: llmReply, delivery: { sheet: 'sent', crm: 'sent' } });

    const sheet = calls.find((c) => c.url.includes('script.google.com'))!;
    const sheetBody = JSON.parse(sheet.init.body as string);
    expect(sheetBody.lead).toMatchObject({ name: 'Jordan Lee', source: 'Website Chatbot', score: 'HOT' });
    expect(sheetBody.lead.transcript).not.toContain('6789'); // scrubbed server-side too

    const fub = calls.find((c) => c.url.includes('followupboss.com'))!;
    expect((fub.init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('fub-test:').toString('base64')}`);
    const event = JSON.parse(fub.init.body as string);
    expect(event).toMatchObject({ source: 'Website Chatbot', person: { firstName: 'Jordan', lastName: 'Lee' } });
  });

  it('skips integrations that are not configured', async () => {
    delete process.env.FUB_API_KEY;
    delete process.env.SHEET_WEBHOOK_URL;
    delete process.env.GROQ_API_KEY;
    expect(await post({ action: 'lead', lead })).toEqual({ summary: 'fallback summary', delivery: { sheet: 'skipped', crm: 'skipped' } });
  });

  it('rejects leads without contact details', async () => {
    const res = await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ action: 'lead', lead: { id: 'x' } }) }));
    expect(res.status).toBe(400);
  });
});

describe('grounding check', () => {
  it('allows real listing prices and numbers the visitor said', () => {
    expect(hasUngroundedPrices('It is listed at $389,000.', 'anything in Cary?')).toBe(false);
    expect(hasUngroundedPrices('Nothing under $250k right now.', 'anything under 250k?')).toBe(false);
    expect(hasUngroundedPrices('Taxes are about $4,200 a year.', 'what are the taxes?')).toBe(true);
  });
});
