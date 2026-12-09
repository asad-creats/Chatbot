/**
 * Lead delivery: Google Sheets (via an Apps Script web app) and, optionally,
 * Follow Up Boss. Each returns a status instead of throwing, so one failing
 * integration never blocks the other.
 */

export type DeliveryStatus = 'sent' | 'skipped' | 'error';

export interface Lead {
  id: string;
  timestamp: string;
  name: string;
  phone: string;
  email: string;
  intent: string;
  area: string;
  budget: string;
  beds: string;
  timeline: string;
  preApproved: string;
  score: string;
  source: string;
  handoffRequested: string;
  summary: string;
  transcript: string;
  propertyAddress: string;
  propertyType: string;
  hadValuation: string;
  viewingRequest: string;
  voice: string;
}

// ── Google Sheets ────────────────────────────────────────────────────────
export async function sendToSheet(lead: Lead): Promise<DeliveryStatus> {
  const url = process.env.SHEET_WEBHOOK_URL;
  if (!url) return 'skipped';
  try {
    // Apps Script answers POSTs with a 302 to the script's output; fetch follows it.
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids a CORS preflight on Apps Script
      body: JSON.stringify({ secret: process.env.SHEET_WEBHOOK_SECRET || undefined, lead }),
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Sheet webhook HTTP ${res.status}`);
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (body.ok === false) throw new Error(`Sheet webhook rejected: ${body.error}`);
    return 'sent';
  } catch (err) {
    console.error('[lead] sheet delivery failed', err);
    return 'error';
  }
}

// ── Follow Up Boss (Events API) ──────────────────────────────────────────
// Docs: https://docs.followupboss.com/reference/events-post
function fubEventType(lead: Lead): string {
  if (lead.intent === 'seller') return 'Seller Inquiry';
  if (lead.viewingRequest) return 'Property Inquiry';
  return 'General Inquiry';
}

export async function sendToFollowUpBoss(lead: Lead): Promise<DeliveryStatus> {
  const apiKey = process.env.FUB_API_KEY;
  if (!apiKey) return 'skipped';

  const [firstName, ...rest] = lead.name.trim().split(/\s+/);
  const tags = ['Website Chatbot', lead.score, lead.intent].filter(Boolean);
  if (lead.handoffRequested === 'yes') tags.push('Call requested');

  const event = {
    source: 'Website Chatbot',
    system: process.env.FUB_SYSTEM || 'TriangleHomesChatbot',
    type: fubEventType(lead),
    message: lead.summary,
    description: [
      [
        `Score: ${lead.score}`,
        `Intent: ${lead.intent}`,
        lead.area && `Area: ${lead.area}`,
        lead.budget && `Budget: ${lead.budget}`,
        lead.beds && `Beds: ${lead.beds}`,
        lead.timeline && `Timeline: ${lead.timeline}`,
        lead.preApproved && `Pre-approved/cash: ${lead.preApproved}`,
        lead.propertyAddress && `Property to sell: ${lead.propertyAddress} (${lead.propertyType})`,
        lead.viewingRequest && `Viewing request: ${lead.viewingRequest}`,
        `Handoff requested: ${lead.handoffRequested}`,
      ]
        .filter(Boolean)
        .join('\n'),
      `Transcript:\n${lead.transcript.slice(0, 8_000)}`,
    ].join('\n\n'),
    person: {
      firstName: firstName || 'Website',
      lastName: rest.join(' ') || 'Visitor',
      phones: lead.phone ? [{ value: lead.phone, type: 'mobile' }] : [],
      emails: lead.email ? [{ value: lead.email }] : [],
      tags,
    },
  };

  try {
    const headers: Record<string, string> = {
      Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`, // API key as username, blank password
      'Content-Type': 'application/json',
    };
    if (process.env.FUB_SYSTEM) headers['X-System'] = process.env.FUB_SYSTEM;
    if (process.env.FUB_SYSTEM_KEY) headers['X-System-Key'] = process.env.FUB_SYSTEM_KEY;

    const res = await fetch('https://api.followupboss.com/v1/events', {
      method: 'POST',
      headers,
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(10_000),
    });
    // 200 = existing person updated, 201 = new person, 204 = lead flow archived it (still accepted)
    if (![200, 201, 204].includes(res.status)) throw new Error(`FUB HTTP ${res.status}: ${await res.text()}`);
    return 'sent';
  } catch (err) {
    console.error('[lead] Follow Up Boss delivery failed', err);
    return 'error';
  }
}
