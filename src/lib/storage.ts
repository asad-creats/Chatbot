/**
 * localStorage persistence — lets /admin work with no backend at all.
 * Every conversation, lead and unanswered question is saved here; the
 * serverless function additionally pushes finished leads to Sheets/CRM.
 */
import type { ConversationRecord, LeadRecord, UnansweredQuestion, Voice } from '../types';

const KEYS = {
  conversations: 'th_conversations',
  leads: 'th_leads',
  unanswered: 'th_unanswered',
  voice: 'th_voice',
} as const;

const MAX_CONVERSATIONS = 400;
export const STORAGE_EVENT = 'th-storage';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(STORAGE_EVENT));
  } catch {
    // Quota exceeded or storage disabled (private mode) — the demo keeps working in memory.
  }
}

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [item, ...list];
  const copy = [...list];
  copy[i] = item;
  return copy;
}

// ── Conversations ────────────────────────────────────────────────────────
export const loadConversations = () => read<ConversationRecord[]>(KEYS.conversations, []);
export function saveConversation(c: ConversationRecord) {
  write(KEYS.conversations, upsert(loadConversations(), c).slice(0, MAX_CONVERSATIONS));
}

// ── Leads ────────────────────────────────────────────────────────────────
export const loadLeads = () => read<LeadRecord[]>(KEYS.leads, []);
export function saveLead(lead: LeadRecord) {
  write(KEYS.leads, upsert(loadLeads(), lead));
}
export function patchLead(id: string, patch: Partial<LeadRecord>) {
  const lead = loadLeads().find((l) => l.id === id);
  if (lead) saveLead({ ...lead, ...patch });
}

// ── Unanswered questions (the FAQ improvement backlog) ──────────────────
export const loadUnanswered = () => read<UnansweredQuestion[]>(KEYS.unanswered, []);
export function addUnanswered(q: UnansweredQuestion) {
  write(KEYS.unanswered, [q, ...loadUnanswered()].slice(0, 500));
}

// ── Preferences ──────────────────────────────────────────────────────────
export const loadVoice = (): Voice => (read<string>(KEYS.voice, 'friendly') === 'luxury' ? 'luxury' : 'friendly');
export const saveVoice = (v: Voice) => write(KEYS.voice, v);

// ── Bulk (used by the seeder and the admin "reset" button) ──────────────
export function replaceAll(data: {
  conversations: ConversationRecord[];
  leads: LeadRecord[];
  unanswered: UnansweredQuestion[];
}) {
  write(KEYS.conversations, data.conversations);
  write(KEYS.leads, data.leads);
  write(KEYS.unanswered, data.unanswered);
}

export const newId = (prefix = 'c') =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
