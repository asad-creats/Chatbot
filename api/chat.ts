/**
 * POST /api/chat — the project's one serverless function.
 *
 *   { action: "answer", question, voice, history, profile }
 *       → LLM answers from listings.json + faq.json only.
 *         Returns { answer, listingIds, confident, wantsHuman }.
 *         { offline: true } when no LLM key is configured (the widget then
 *         answers from the same JSON data locally).
 *
 *   { action: "lead", lead }
 *       → one-line AI summary, then pushes the lead to Google Sheets and
 *         (optionally) Follow Up Boss. Returns { summary, delivery }.
 *
 * GET /api/chat → which integrations are configured (no secrets), for /admin.
 *
 * Uses the Web-standard Request/Response handler signature that Vercel's
 * Node.js runtime supports for non-Next.js projects.
 */
import { getProvider, type LLMMessage } from './_lib/llm.js';
import { LISTING_IDS, hasUngroundedPrices, systemPrompt, type Voice } from './_lib/knowledge.js';
import { sendToFollowUpBoss, sendToSheet, type Lead } from './_lib/crm.js';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Second line of defence (the widget redacts first): strip SSN / card-like numbers. */
const scrub = (text: string) =>
  text.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[SSN removed]').replace(/\b(?:\d[ -]?){13,19}\b/g, '[number removed]');

export function GET(): Response {
  const provider = getProvider();
  return json({
    ok: true,
    llm: Boolean(provider),
    provider: provider?.name ?? 'none',
    model: provider?.model ?? '',
    sheet: Boolean(process.env.SHEET_WEBHOOK_URL),
    crm: Boolean(process.env.FUB_API_KEY),
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  if (body.action === 'answer') return answer(body);
  if (body.action === 'lead') return lead(body);
  return json({ error: 'Unknown action' }, 400);
}

// ── Free-text Q&A ────────────────────────────────────────────────────────
async function answer(body: Record<string, unknown>): Promise<Response> {
  const provider = getProvider();
  if (!provider) return json({ offline: true, reason: 'LLM_NOT_CONFIGURED' });

  const question = scrub(str(body.question, 500)).trim();
  if (!question) return json({ error: 'Missing question' }, 400);
  const voice: Voice = body.voice === 'luxury' ? 'luxury' : 'friendly';

  const profile: Record<string, string> = {};
  if (body.profile && typeof body.profile === 'object') {
    for (const [k, v] of Object.entries(body.profile as Record<string, unknown>).slice(0, 10)) {
      if (typeof v === 'string') profile[k.slice(0, 20)] = v.slice(0, 60);
    }
  }

  const history: LLMMessage[] = Array.isArray(body.history)
    ? (body.history as { role?: string; content?: string }[])
        .slice(-8)
        .filter((h) => (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .map((h) => ({ role: h.role as 'user' | 'assistant', content: scrub(h.content!.slice(0, 600)) }))
    : [];

  const nowLabel = new Date().toLocaleString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    hour: 'numeric',
    minute: '2-digit',
  });

  try {
    const raw = await provider.complete(
      [{ role: 'system', content: systemPrompt(voice, profile, nowLabel) }, ...history, { role: 'user', content: question }],
      { json: true, maxTokens: 350, temperature: 0.2 },
    );
    const parsed = parseModelReply(raw);
    let text = typeof parsed.answer === 'string' ? stripListingIds(parsed.answer).slice(0, 900) : '';
    let confident = parsed.confident !== false && Boolean(text);
    const listingIds = Array.isArray(parsed.listingIds) ? parsed.listingIds.filter((id) => LISTING_IDS.has(id)).slice(0, 3) : [];

    // Guardrail: a dollar figure that isn't in our data means the model made it up.
    if (text && hasUngroundedPrices(text, `${question} ${JSON.stringify(profile)}`)) {
      console.warn('[answer] ungrounded price blocked:', text);
      text = '';
      confident = false;
    }

    return json({ answer: text, listingIds: confident ? listingIds : [], confident, wantsHuman: parsed.wantsHuman === true });
  } catch (err) {
    console.error('[answer] LLM call failed', err);
    return json({ error: 'LLM_ERROR' }, 502);
  }
}

/** Internal listing ids ("th-103") are for the cards, never for the visitor's eyes. */
export function stripListingIds(answer: string): string {
  let out = answer;
  for (const id of LISTING_IDS) {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\s*[(\\[]\\s*(?:id[:\\s]*)?${esc}\\s*[)\\]]|\\b${esc}\\b`, 'gi'), '');
  }
  return out.replace(/\s+([.,;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

type ModelReply = Partial<{ answer: string; listingIds: string[]; confident: boolean; wantsHuman: boolean }>;

/**
 * Models occasionally wrap the JSON in prose or skip it entirely ("I'm sorry to
 * hear that."). Accept the JSON object if there is one; otherwise use plain
 * text as the answer, trusted only when it states no facts (no digits).
 */
export function parseModelReply(raw: string): ModelReply {
  const text = raw.trim();
  for (const candidate of [text, text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)]) {
    try {
      const obj = JSON.parse(candidate) as unknown;
      if (obj && typeof obj === 'object') return obj as ModelReply;
    } catch {
      /* try the next form */
    }
  }
  if (!text || text.startsWith('{')) return {};
  return { answer: text, listingIds: [], confident: !/\d/.test(text), wantsHuman: false };
}

// ── Lead capture ─────────────────────────────────────────────────────────
async function lead(body: Record<string, unknown>): Promise<Response> {
  const l = (body.lead ?? {}) as Record<string, unknown>;
  const record: Lead = {
    id: str(l.id, 64),
    timestamp: str(l.timestamp, 40) || new Date().toISOString(),
    name: str(l.name, 80),
    phone: str(l.phone, 30),
    email: str(l.email, 254),
    intent: str(l.intent, 20),
    area: str(l.area, 60),
    budget: str(l.budget, 40),
    beds: str(l.beds, 10),
    timeline: str(l.timeline, 20),
    preApproved: str(l.preApproved, 20),
    score: ['HOT', 'WARM', 'COLD'].includes(l.score as string) ? (l.score as string) : 'COLD',
    source: 'Website Chatbot',
    handoffRequested: l.handoffRequested === 'yes' ? 'yes' : 'no',
    summary: str(l.summary, 400),
    transcript: scrub(str(l.transcript, 40_000)),
    propertyAddress: str(l.propertyAddress, 160),
    propertyType: str(l.propertyType, 30),
    hadValuation: str(l.hadValuation, 40),
    viewingRequest: str(l.viewingRequest, 160),
    voice: str(l.voice, 10),
  };
  if (!record.id || !record.name || !record.phone) return json({ error: 'Lead needs id, name and phone' }, 400);

  record.summary = (await aiSummary(record)) || record.summary;

  const [sheet, crm] = await Promise.all([sendToSheet(record), sendToFollowUpBoss(record)]);
  return json({ summary: record.summary, delivery: { sheet, crm } });
}

/** One-line summary for the agent. Falls back to the widget's rule-based one. */
async function aiSummary(lead: Lead): Promise<string | null> {
  const provider = getProvider();
  if (!provider) return null;
  try {
    const text = await provider.complete(
      [
        {
          role: 'system',
          content:
            'You write one-line CRM notes for real estate agents. Summarize the chatbot conversation in ONE sentence (max 30 words): who they are, what they want (area, budget, beds, timeline, financing), and any request such as a call-back or viewing. Use only facts from the conversation. Plain text, no quotes.',
        },
        {
          role: 'user',
          content: `Lead fields: ${JSON.stringify({ ...lead, transcript: undefined })}\n\nTranscript:\n${lead.transcript.slice(-6_000)}`,
        },
      ],
      { maxTokens: 80, temperature: 0.2 },
    );
    return text.trim().replace(/^["']|["']$/g, '').split('\n')[0].slice(0, 300) || null;
  } catch (err) {
    console.error('[lead] summary failed', err);
    return null;
  }
}
