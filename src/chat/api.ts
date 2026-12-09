/**
 * Client for the single serverless endpoint, /api/chat.
 *   action "answer" → LLM answers a free-text question from listings + FAQ
 *   action "lead"   → AI summary + push to Google Sheet + optional Follow Up Boss
 * Both degrade gracefully when the backend or keys are missing.
 */
import type { DeliveryStatus, LeadRecord, Voice } from '../types';
import { localAnswer } from './localAnswer';

export interface AnswerResult {
  answer: string;
  listingIds: string[];
  /** false = the bot couldn't answer from its data (logged for the FAQ backlog). */
  confident: boolean;
  wantsHuman: boolean;
  /** Which engine answered — shown in admin transcripts for debugging. */
  engine?: 'llm' | 'local';
}

export interface HistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

const TIMEOUT_MS = 15_000;

async function postJson<T>(body: unknown): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function askQuestion(args: {
  question: string;
  voice: Voice;
  history: HistoryItem[];
  profile: Record<string, string>;
}): Promise<AnswerResult> {
  try {
    const data = await postJson<AnswerResult>({ action: 'answer', ...args });
    if (typeof data.answer !== 'string') throw new Error('Bad response');
    return { ...data, engine: 'llm' };
  } catch {
    // No backend / no API key / network error → answer from local data.
    return { ...localAnswer(args.question, args.voice), engine: 'local' };
  }
}

export interface LeadSubmitResult {
  summary: string;
  delivery: { sheet: DeliveryStatus; crm: DeliveryStatus };
}

export async function submitLead(lead: LeadRecord): Promise<LeadSubmitResult> {
  try {
    return await postJson<LeadSubmitResult>({ action: 'lead', lead });
  } catch {
    return { summary: lead.summary, delivery: { sheet: 'local-only', crm: 'local-only' } };
  }
}

export interface BackendStatus {
  ok: boolean;
  llm: boolean;
  provider: string;
  model: string;
  sheet: boolean;
  crm: boolean;
}

export async function getBackendStatus(): Promise<BackendStatus | null> {
  try {
    const res = await fetch('/api/chat', { method: 'GET' });
    if (!res.ok) return null;
    return (await res.json()) as BackendStatus;
  } catch {
    return null;
  }
}
