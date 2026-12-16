/**
 * ChatEngine — the hybrid conversation brain.
 *
 *  • A scripted, button-driven qualification flow (a small state machine of
 *    "steps") handles everything that matters for lead quality.
 *  • Any free-text question, at any step, goes to the LLM (or the offline
 *    answerer), after which the visitor is returned to the step they were on.
 *  • Handoff to a human and "Book a viewing" can interrupt the flow at any
 *    point; the engine remembers where to resume.
 *
 * The engine is framework-agnostic (React subscribes via useSyncExternalStore)
 * and every side effect is injectable, which keeps it unit-testable.
 */
import type { ConversationRecord, LeadProfile, TranscriptLine, Voice } from '../types';
import { renderParts, TEMPLATES, type TemplateKey, type TemplateRef } from './templates';
import { AREAS, getListing, formatPrice, LISTINGS } from './knowledge';
import {
  findArea,
  findBedsInQuestion,
  findEmail,
  findPhone,
  withoutContactDetails,
  findNearbyTown,
  isSkip,
  smallTalk,
  type SmallTalk,
  looksLikePlaceName,
  readsLikeSentence,
  looksLikeQuestion,
  parseBeds,
  parseBudget,
  parseEmail,
  parseIntent,
  parseName,
  parsePhone,
  parsePreApproval,
  parsePropertyType,
  parseTimeline,
  parseYesNo,
  wordCount,
} from './parsers';
import { featuredListings, listingsInArea, matchListings } from './matching';
import { isOfficeOpen, nextOpeningDay, timeOfDay, wantsHuman } from './handoff';
import { redactSensitive } from './sensitive';
import { askQuestion, submitLead, type AnswerResult, type HistoryItem, type LeadSubmitResult } from './api';
import { buildLeadRecord } from './leads';
import * as storage from '../lib/storage';

// ─── Types ──────────────────────────────────────────────────────────────

export type StepId =
  | 'intent'
  | 'buyer_area'
  | 'area_other'
  | 'buyer_budget'
  | 'buyer_beds'
  | 'buyer_timeline'
  | 'buyer_preapproved'
  | 'seller_address'
  | 'seller_type'
  | 'seller_timeline'
  | 'seller_valuation'
  | 'browse_area'
  | 'browse_offer'
  | 'contact_name'
  | 'contact_phone'
  | 'contact_email'
  | 'resume_offer'
  | 'done';

/** Why we're collecting contact details — changes the wording and what happens next. */
export type ContactPurpose = 'qualify' | 'seller' | 'updates' | 'handoff' | 'viewing';

export interface QuickReply {
  label: string;
  value: string;
}

export type ChatMessage =
  | { id: string; role: 'bot'; kind: 'template'; parts: TemplateRef[]; at: string }
  | { id: string; role: 'bot'; kind: 'text'; text: string; at: string; engine?: 'llm' | 'local' }
  | { id: string; role: 'bot'; kind: 'listings'; listingIds: string[]; at: string }
  | { id: string; role: 'user'; kind: 'text'; text: string; at: string };

export interface ChatState {
  conversationId: string;
  startedAt: string;
  started: boolean;
  voice: Voice;
  messages: ChatMessage[];
  step: StepId;
  typing: boolean;
  busy: boolean;
  profile: LeadProfile;
  contactPurpose: ContactPurpose | null;
  /** Where to return after a handoff / viewing detour. */
  resumeStep: StepId | null;
  resumePurpose: ContactPurpose | null;
  /** One-off buttons shown before the step's own options (e.g. "Talk to an agent"). */
  extraReplies: QuickReply[];
  /** Steps the visitor answered, in order — feeds the admin funnel. */
  answered: string[];
  leadSaved: boolean;
}

export interface EngineDeps {
  ask: typeof askQuestion;
  submit: (lead: Parameters<typeof submitLead>[0]) => Promise<LeadSubmitResult>;
  /** Simulated typing time before a bot message appears. */
  typingDelay: (text: string) => number;
  persist: boolean;
  now: () => Date;
}

// ─── Static options ─────────────────────────────────────────────────────

const opts = (...labels: string[]): QuickReply[] => labels.map((l) => ({ label: l, value: l }));
const uniqueReplies = (replies: QuickReply[]) => replies.filter((r, i) => replies.findIndex((x) => x.value === r.value) === i);

export const AGENT_REPLY: QuickReply = { label: 'Talk to an agent', value: '__agent__' };
const RESTART_REPLY: QuickReply = { label: 'Start over', value: '__restart__' };

const OPTIONS: Partial<Record<StepId, QuickReply[]>> = {
  intent: opts('Buying', 'Selling', 'Just browsing'),
  buyer_area: [...opts(...AREAS), { label: 'Other', value: '__other__' }],
  buyer_budget: opts('Under $300k', '$300–500k', '$500–750k', '$750k+'),
  buyer_beds: opts('1+', '2+', '3+', '4+'),
  buyer_timeline: opts('0–3 months', '3–6 months', '6+ months'),
  buyer_preapproved: [
    { label: 'Yes (pre-approved or cash)', value: 'yes' },
    { label: 'No', value: 'no' },
    { label: 'Not sure', value: 'not sure' },
  ],
  seller_type: opts('Single-family', 'Townhome', 'Condo', 'Other'),
  seller_timeline: opts('0–3 months', '3–6 months', '6+ months'),
  seller_valuation: [
    { label: 'Yes, recently', value: 'Yes' },
    { label: 'No — I’d like one', value: 'No, would like one' },
    { label: 'Not yet', value: 'No' },
  ],
  browse_area: [...opts(...AREAS), { label: 'Anywhere', value: '__any__' }],
  browse_offer: [
    { label: 'Yes, send me listings', value: 'yes' },
    { label: 'No thanks', value: 'no' },
  ],
  contact_email: [{ label: 'Skip', value: '__skip__' }],
  resume_offer: [
    { label: 'Continue', value: 'continue' },
    { label: 'I’m all set', value: 'stop' },
  ],
};

const QUALIFYING_STEPS: StepId[] = [
  'intent',
  'buyer_area',
  'area_other',
  'buyer_budget',
  'buyer_beds',
  'buyer_timeline',
  'buyer_preapproved',
  'seller_address',
  'seller_type',
  'seller_timeline',
  'seller_valuation',
  'browse_area',
  'browse_offer',
];
const CONTACT_STEPS: StepId[] = ['contact_name', 'contact_phone', 'contact_email'];

const REFUSAL = /\b(rather not|prefer not|don'?t want to|do not want to|not comfortable|no thanks|nope|skip)\b/i;
const NOT_SURE = /^(not sure|unsure|flexible|no idea|don'?t know|idk|depends|any|anything|no preference|whatever)\b/i;

const emptyProfile = (): LeadProfile => ({
  intent: 'unknown',
  area: '',
  budget: '',
  budgetMin: null,
  budgetMax: null,
  beds: null,
  timeline: '',
  preApproved: '',
  propertyAddress: '',
  propertyType: '',
  hadValuation: '',
  viewingListingId: '',
  name: '',
  phone: '',
  email: '',
  emailAsked: false,
  handoffRequested: false,
});

const defaultDeps: EngineDeps = {
  ask: askQuestion,
  submit: submitLead,
  typingDelay: (text) => Math.min(1100, Math.max(450, 250 + text.length * 7)),
  persist: true,
  now: () => new Date(),
};

const sleep = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

// ─── Engine ─────────────────────────────────────────────────────────────

export class ChatEngine {
  private state: ChatState;
  private listeners = new Set<() => void>();
  private queue: Promise<void> = Promise.resolve();
  private deps: EngineDeps;
  private msgSeq = 0;
  /** Lead sends go out one at a time, so a later update never lands before the first save. */
  private submitQueue: Promise<unknown> = Promise.resolve();

  constructor(voice: Voice, deps: Partial<EngineDeps> = {}) {
    this.deps = { ...defaultDeps, ...deps };
    this.state = this.freshState(voice);
  }

  // ── Store plumbing (useSyncExternalStore) ──────────────────────────────
  getState = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(patch: Partial<ChatState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }
  private setProfile(patch: Partial<LeadProfile>) {
    this.set({ profile: { ...this.state.profile, ...patch } });
  }

  private freshState(voice: Voice): ChatState {
    return {
      conversationId: storage.newId('c'),
      startedAt: this.deps.now().toISOString(),
      started: false,
      voice,
      messages: [],
      step: 'intent',
      typing: false,
      busy: false,
      profile: emptyProfile(),
      contactPurpose: null,
      resumeStep: null,
      resumePurpose: null,
      extraReplies: [],
      answered: [],
      leadSaved: false,
    };
  }

  /** Serialises actions so rapid clicks can't interleave two flows. */
  private enqueue(task: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(async () => {
      this.set({ busy: true });
      try {
        await task();
      } catch (err) {
        console.error('[chat] action failed', err);
      } finally {
        this.set({ busy: false, typing: false });
      }
    });
    return this.queue;
  }

  // ── Public API ─────────────────────────────────────────────────────────

  /** Opens the conversation with the greeting (idempotent). */
  start() {
    if (this.state.started) return this.queue;
    this.set({ started: true, startedAt: this.deps.now().toISOString() });
    return this.enqueue(async () => {
      await this.say([{ key: 'greeting', vars: { timeOfDay: timeOfDay(this.deps.now()) } }]);
    });
  }

  /** Free text typed into the input box. */
  send(raw: string) {
    const text = raw.trim().slice(0, 500);
    if (!text) return this.queue;
    this.ensureStarted();
    return this.enqueue(async () => {
      // Guardrail: never store or forward SSNs / card numbers.
      const { text: safe, found } = redactSensitive(text);
      this.addUser(safe);
      if (found) {
        await this.say([{ key: 'sensitive_warning' }]);
        await this.reprompt(false);
        return;
      }
      await this.handle(safe, false);
    });
  }

  /** A quick-reply button was tapped. */
  choose(reply: QuickReply) {
    return this.enqueue(async () => {
      this.addUser(reply.label);
      await this.handle(reply.value, true);
    });
  }

  /** The always-visible "Talk to an agent" button. */
  talkToAgent() {
    this.ensureStarted();
    return this.enqueue(async () => {
      this.addUser('I’d like to talk to an agent.');
      await this.startHandoff();
    });
  }

  /** "Book a viewing" — from a card in the chat or on the website. */
  bookViewing(listingId: string) {
    const listing = getListing(listingId);
    if (!listing) return this.queue;
    // Mark started synchronously so the widget doesn't also queue a greeting.
    this.ensureStarted();
    return this.enqueue(async () => {
      this.addUser(`I’d like to book a viewing of ${listing.address}.`);
      const p = this.state.profile;
      this.setProfile({
        viewingListingId: listing.id,
        intent: p.intent === 'unknown' ? 'buyer' : p.intent,
        area: p.area || listing.city,
      });
      this.markAnswered('viewing');
      this.rememberResumePoint();
      await this.startContact('viewing');
    });
  }

  setVoice(voice: Voice) {
    this.set({ voice });
    if (this.deps.persist) storage.saveVoice(voice);
    this.persistConversation();
  }

  restart() {
    return this.enqueue(async () => {
      this.state = this.freshState(this.state.voice);
      this.set({ started: true });
      await this.say([{ key: 'greeting', vars: { timeOfDay: timeOfDay(this.deps.now()) } }]);
    });
  }

  /** Quick replies to show under the latest bot message. */
  quickReplies(): QuickReply[] {
    const s = this.state;
    if (s.typing || s.busy) return [];
    if (s.step === 'done') {
      return uniqueReplies([...s.extraReplies, ...(s.profile.handoffRequested ? [] : [AGENT_REPLY]), RESTART_REPLY]);
    }
    return uniqueReplies([...s.extraReplies, ...(OPTIONS[s.step] ?? [])]);
  }

  /** Rendered transcript (used for storage, the CRM and the LLM history). */
  transcript(): TranscriptLine[] {
    return this.state.messages.map((m) => ({ role: m.role, text: this.messageText(m), at: m.at }));
  }

  messageText(m: ChatMessage): string {
    if (m.role === 'user') return m.text;
    if (m.kind === 'template') return renderParts(m.parts, this.state.voice);
    if (m.kind === 'text') return m.text;
    const homes = m.listingIds
      .map((id) => getListing(id))
      .filter(Boolean)
      .map((l) => `${l!.address}, ${l!.city} (${formatPrice(l!.price)})`);
    return `[Showed listings: ${homes.join('; ')}]`;
  }

  // ── Core input handling ────────────────────────────────────────────────

  private async handle(input: string, fromButton: boolean) {
    this.set({ extraReplies: [] });

    if (input === '__agent__') return this.startHandoff();
    if (input === '__restart__') {
      this.state = { ...this.freshState(this.state.voice), started: true };
      this.set({});
      return this.say([{ key: 'greeting', vars: { timeOfDay: timeOfDay(this.deps.now()) } }]);
    }
    const step = this.state.step;

    // A phone number or email can arrive in any message ("Ana, 919-555-0142",
    // "call me at …"). Keep it, so we never ask for something we already have.
    if (!fromButton && step !== 'contact_phone' && step !== 'contact_email') {
      const { phone } = this.captureContactDetails(input);
      if (phone && !withoutContactDetails(input) && step !== 'contact_name') {
        // The message was just a number, typed at some other question.
        await this.say([{ key: 'phone_noted', vars: { phone } }]);
        if (this.state.contactPurpose) return this.nextContactStep();
        return this.reprompt(false);
      }
    }

    if (!fromButton && wantsHuman(input)) return this.startHandoff();

    if (step === 'done') {
      const small = fromButton ? null : smallTalk(input);
      return small ? this.replySmallTalk(small) : this.answerQuestion(input);
    }

    // Typed text that reads like a question → LLM, then back to the flow.
    const isQuestion =
      !fromButton &&
      looksLikeQuestion(input) &&
      !(step === 'contact_email' && input.includes('@')) &&
      !(step === 'contact_name' && parseName(input).ok); // "Will Mayfield" is a name, not a question
    if (isQuestion) return this.answerQuestion(input);

    const handled = await this.applyAnswer(step, input, fromButton);
    if (handled) return;

    // "hi", "thanks", "ok"… get a scripted reply, then the question again.
    const small = smallTalk(input);
    if (small) return this.replySmallTalk(small);

    // Not an answer: a statement ("my mom is sick") or long free text goes to the
    // answerer, which replies and then returns to the question.
    if (wordCount(input) > 5 || readsLikeSentence(input)) return this.answerQuestion(input);
    // These error messages already ask again ("Could you send a 10-digit
    // number…?"); only the generic "didn't catch that" needs the question repeated.
    const invalidKey = this.invalidKeyFor(step);
    await this.say([{ key: invalidKey }]);
    if (invalidKey === 'didnt_catch') await this.reprompt(false);
  }

  private invalidKeyFor(step: StepId) {
    if (step === 'contact_name') return 'name_invalid' as const;
    if (step === 'contact_phone') return 'phone_invalid' as const;
    if (step === 'contact_email') return 'email_invalid' as const;
    if (step === 'buyer_area') return 'area_invalid' as const;
    if (step === 'browse_area') return 'browse_area_invalid' as const;
    return 'didnt_catch' as const;
  }

  /** Saves a phone number or email found in a message, unless we already have one. */
  private captureContactDetails(text: string): { phone: string | null; email: string | null } {
    const p = this.state.profile;
    const phone = findPhone(text);
    const email = findEmail(text);
    const patch: Partial<LeadProfile> = {};
    if (phone && !p.phone) patch.phone = phone;
    if (email && !p.email) Object.assign(patch, { email, emailAsked: true });
    if (Object.keys(patch).length) this.setProfile(patch);
    return { phone, email };
  }

  private async replySmallTalk(kind: SmallTalk) {
    const done = this.state.step === 'done';
    if (kind === 'hello') {
      await this.say([{ key: done ? 'small_hello_done' : 'small_hello' }]);
      if (!done) await this.reprompt(false);
    } else if (kind === 'thanks') {
      await this.say([{ key: 'small_thanks' }]);
      if (!done) await this.reprompt(false);
    } else if (kind === 'bye') {
      await this.say([{ key: 'small_bye' }]);
    } else if (done) {
      await this.say([{ key: 'all_set' }]);
    } else {
      await this.reprompt(false);
    }
  }

  /**
   * Tries to apply `input` as the answer to `step`.
   * Returns false if it couldn't be understood as an answer.
   */
  private async applyAnswer(step: StepId, input: string, fromButton: boolean): Promise<boolean> {
    const p = this.state.profile;

    switch (step) {
      case 'intent': {
        const map: Record<string, 'buyer' | 'seller' | 'browser'> = {
          Buying: 'buyer',
          Selling: 'seller',
          'Just browsing': 'browser',
        };
        const intent = fromButton ? map[input] : parseIntent(input).ok ? (parseIntent(input) as { value: 'buyer' }).value : null;
        if (!intent) return false;
        this.setProfile({ intent });
        this.markAnswered('intent');
        if (intent === 'buyer') {
          // "I want to buy a 3 bed in Cary under 400k" answers several questions at once.
          if (!fromButton) this.prefillBuyer(input);
          await this.advanceBuyer();
          return true;
        }
        await this.goTo(intent === 'seller' ? 'seller_address' : 'browse_area');
        return true;
      }

      case 'buyer_area':
      case 'area_other': {
        if (input === '__other__') {
          await this.goTo('area_other');
          return true;
        }
        const served = findArea(input);
        const nearby = served ? null : findNearbyTown(input);
        if (served) {
          this.setProfile({ area: served });
        } else if (NOT_SURE.test(input) || /anywhere/i.test(input)) {
          this.setProfile({ area: '' });
        } else if (nearby || (step === 'area_other' && looksLikePlaceName(input))) {
          // A town we don't cover — accept it, but be upfront. Unknown words at the
          // main question ("two", "cheap") aren't taken as a town; "Other" is the way
          // to type any town.
          const area = nearby ?? input.trim().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
          this.setProfile({ area });
          await this.say([{ key: 'area_outside', vars: { area } }]);
        } else {
          return false;
        }
        this.markAnswered('buyer_area');
        if (!fromButton) this.prefillBuyer(input);
        await this.advanceBuyer();
        return true;
      }

      case 'buyer_budget': {
        if (NOT_SURE.test(input)) {
          this.setProfile({ budget: 'Not sure', budgetMin: null, budgetMax: null });
        } else {
          const b = parseBudget(input);
          if (!b.ok) return false;
          this.setProfile({
            budget: b.value.label,
            budgetMin: b.value.min,
            budgetMax: Number.isFinite(b.value.max) ? b.value.max : null,
          });
        }
        this.markAnswered('buyer_budget');
        if (!fromButton) this.prefillBuyer(input);
        await this.advanceBuyer();
        return true;
      }

      case 'buyer_beds': {
        if (NOT_SURE.test(input)) this.setProfile({ beds: null });
        else {
          const b = parseBeds(input);
          if (!b.ok) return false;
          this.setProfile({ beds: b.value });
        }
        this.markAnswered('buyer_beds');
        if (!fromButton) this.prefillBuyer(input);
        await this.advanceBuyer();
        return true;
      }

      case 'buyer_timeline':
      case 'seller_timeline': {
        const t = parseTimeline(input);
        if (!t.ok) return false;
        this.setProfile({ timeline: t.value });
        this.markAnswered(step);
        if (step === 'seller_timeline') {
          await this.goTo('seller_valuation');
          return true;
        }
        if (!fromButton) this.prefillBuyer(input);
        await this.advanceBuyer();
        return true;
      }

      case 'buyer_preapproved': {
        const a = parsePreApproval(input);
        if (!a.ok) return false;
        this.setProfile({ preApproved: a.value });
        this.markAnswered('buyer_preapproved');
        await this.advanceBuyer();
        return true;
      }

      case 'seller_address': {
        if (input.length < 2 || input.length > 160) return false;
        this.setProfile({ propertyAddress: input, area: findArea(input) ?? p.area });
        this.markAnswered('seller_address');
        await this.goTo('seller_type');
        return true;
      }

      case 'seller_type': {
        const t = parsePropertyType(input);
        if (!t.ok) return false;
        this.setProfile({ propertyType: t.value === 'other' ? 'Other' : t.value });
        this.markAnswered('seller_type');
        await this.goTo('seller_timeline');
        return true;
      }

      case 'seller_valuation': {
        let v: string | null = null;
        if (/would like|like one|want one|please|interested/i.test(input)) v = 'No, would like one';
        else {
          const yn = parseYesNo(input);
          if (yn.ok) v = yn.value === 'yes' ? 'Yes' : 'No';
        }
        if (!v) return false;
        this.setProfile({ hadValuation: v });
        this.markAnswered('seller_valuation');
        const area = this.state.profile.area;
        const comps = area ? listingsInArea(area, 2) : [];
        if (comps.length) {
          await this.say([{ key: 'seller_comps', vars: { area } }]);
          await this.showListings(comps.map((l) => l.id));
        }
        await this.startContact('seller');
        return true;
      }

      case 'browse_area': {
        const any = input === '__any__' || NOT_SURE.test(input) || /anywhere/i.test(input);
        const area = any ? '' : findArea(input);
        if (!any && !area) return false;
        this.setProfile({ area: area ?? '' });
        this.markAnswered('browse_area');
        const homes = area ? LISTINGS.filter((l) => l.city === area).slice(0, 3) : featuredListings(3);
        await this.say([{ key: 'browse_listings' }]);
        await this.showListings(homes.map((l) => l.id));
        await this.goTo('browse_offer');
        return true;
      }

      case 'browse_offer': {
        const yn = fromButton ? input : parseYesNo(input).ok ? (parseYesNo(input) as { value: string }).value : null;
        if (!yn) return false;
        this.markAnswered('browse_offer');
        if (yn === 'yes') await this.startContact('updates');
        else {
          await this.say([{ key: 'browse_decline' }]);
          this.set({ step: 'done' });
        }
        return true;
      }

      case 'contact_name': {
        // "Ana Ruiz, 919-555-0142": the number was already kept; parse the rest.
        const n = parseName(withoutContactDetails(input));
        if (!n.ok) {
          if (REFUSAL.test(input)) return this.declineContact().then(() => true);
          return false;
        }
        this.setProfile({ name: n.value });
        this.markAnswered('contact_name');
        await this.nextContactStep();
        return true;
      }

      case 'contact_phone': {
        const ph = parsePhone(input);
        if (!ph.ok) {
          if (REFUSAL.test(input)) return this.declineContact().then(() => true);
          return false;
        }
        this.setProfile({ phone: ph.value });
        this.markAnswered('contact_phone');
        await this.nextContactStep();
        return true;
      }

      case 'contact_email': {
        if (input === '__skip__' || isSkip(input)) {
          this.setProfile({ email: '', emailAsked: true });
        } else {
          const e = parseEmail(input);
          if (!e.ok) return false;
          this.setProfile({ email: e.value, emailAsked: true });
          this.markAnswered('contact_email');
        }
        await this.nextContactStep();
        return true;
      }

      case 'resume_offer': {
        const go = input === 'continue' || /\b(continue|yes|sure|ok|okay|go on|keep going)\b/i.test(input);
        const stop = input === 'stop' || /\b(no|all set|done|that'?s all|i'?m good)\b/i.test(input);
        if (go) {
          await this.resumeFlow();
          return true;
        }
        if (stop) {
          this.set({ resumeStep: null, resumePurpose: null, step: 'done' });
          await this.say([{ key: 'all_set' }]);
          return true;
        }
        return false;
      }

      default:
        return false;
    }
  }

  // ── Flow helpers ───────────────────────────────────────────────────────

  private async goTo(step: StepId) {
    this.set({ step });
    await this.say(this.promptFor(step, false));
  }

  /** Re-asks the current step, e.g. after answering a side question. */
  private async reprompt(withResumePrefix: boolean) {
    const step = this.state.step;
    if (step === 'done') return;
    const parts = this.promptFor(step, true);
    await this.say(withResumePrefix ? [{ key: 'resume' }, ...parts] : parts);
  }

  private promptFor(step: StepId, isReprompt: boolean): TemplateRef[] {
    const p = this.state.profile;
    const firstName = p.name.split(' ')[0] ?? '';
    const purpose = this.state.contactPurpose;
    switch (step) {
      case 'intent':
        return [{ key: 'intent_reprompt' }];
      case 'contact_name': {
        if (purpose === 'handoff') return [{ key: 'handoff_ask_name' }];
        if (purpose === 'viewing') {
          const l = getListing(p.viewingListingId);
          return [{ key: 'viewing_ask_name', vars: { address: l?.address ?? 'this home' } }];
        }
        if (isReprompt) return [{ key: 'ask_name' }];
        if (purpose === 'seller') return [{ key: 'contact_seller' }];
        if (purpose === 'updates') return [{ key: 'contact_updates' }];
        return [{ key: 'contact_after_listings' }];
      }
      case 'contact_phone':
        if (purpose === 'handoff') return [{ key: 'handoff_ask_phone', vars: { firstName } }];
        if (purpose === 'viewing') return [{ key: 'viewing_ask_phone', vars: { firstName } }];
        return [{ key: 'ask_phone', vars: { firstName } }];
      case 'contact_email':
        return [{ key: 'ask_email' }];
      case 'resume_offer':
        return [{ key: 'resume_offer' }];
      case 'done':
        return [];
      default: {
        // Second time round, drop the "Awesome!"-style opener.
        const again = `${step}_again`;
        return [{ key: isReprompt && again in TEMPLATES ? (again as TemplateKey) : step }];
      }
    }
  }

  private isAnswered(step: string) {
    return this.state.answered.includes(step);
  }

  /**
   * Picks up details the visitor gave before we asked ("3 bed in Cary under
   * 400k, pre-approved") so we don't ask for them again.
   */
  private prefillBuyer(text: string) {
    if (!this.isAnswered('buyer_area')) {
      const area = findArea(text);
      if (area) {
        this.setProfile({ area });
        this.markAnswered('buyer_area');
      }
    }
    if (!this.isAnswered('buyer_budget') && /\$|\d\s*(k|m|mil|million)\b|\b(budget|under|below|max|up to|around|between)\b/i.test(text)) {
      const b = parseBudget(text);
      if (b.ok) {
        this.setProfile({
          budget: b.value.label,
          budgetMin: b.value.min,
          budgetMax: Number.isFinite(b.value.max) ? b.value.max : null,
        });
        this.markAnswered('buyer_budget');
      }
    }
    if (!this.isAnswered('buyer_beds')) {
      const beds = findBedsInQuestion(text);
      if (beds) {
        this.setProfile({ beds });
        this.markAnswered('buyer_beds');
      }
    }
    if (!this.isAnswered('buyer_timeline') && /\b(asap|soon|immediately|right away|months?|weeks?|years?|spring|summer|fall|autumn|winter)\b/i.test(text)) {
      const t = parseTimeline(text);
      if (t.ok) {
        this.setProfile({ timeline: t.value });
        this.markAnswered('buyer_timeline');
      }
    }
    if (!this.isAnswered('buyer_preapproved') && /pre-?approved|\bcash\b/i.test(text)) {
      const a = parsePreApproval(text);
      if (a.ok) {
        this.setProfile({ preApproved: a.value });
        this.markAnswered('buyer_preapproved');
      }
    }
  }

  /** Asks the first buyer question not answered yet, or shows matches when all are. */
  private async advanceBuyer() {
    const order: StepId[] = ['buyer_area', 'buyer_budget', 'buyer_beds', 'buyer_timeline', 'buyer_preapproved'];
    const next = order.find((s) => !this.isAnswered(s));
    if (next) return this.goTo(next);
    await this.showBuyerMatches();
    await this.startContact('qualify');
  }

  private async showBuyerMatches() {
    const p = this.state.profile;
    const { listings, exactCount } = matchListings({
      area: AREAS.includes(p.area) ? p.area : null,
      minPrice: p.budgetMin,
      maxPrice: p.budgetMax,
      minBeds: p.beds,
    });
    if (!listings.length) return;
    const key = exactCount === listings.length ? 'listings_exact' : exactCount > 0 ? 'listings_partial' : 'listings_close';
    await this.say([{ key }]);
    await this.showListings(listings.map((l) => l.id));
    this.markAnswered('listings_shown');
  }

  // ── Contact capture (shared by qualify / seller / updates / handoff / viewing) ──

  private async startContact(purpose: ContactPurpose) {
    this.set({ contactPurpose: purpose });
    await this.nextContactStep();
  }

  private async nextContactStep() {
    const p = this.state.profile;
    const purpose = this.state.contactPurpose ?? 'qualify';
    const wantsEmail = purpose === 'qualify' || purpose === 'seller' || purpose === 'updates';
    if (!p.name) return this.goTo('contact_name');
    if (!p.phone) return this.goTo('contact_phone');
    if (wantsEmail && !p.emailAsked) {
      // Email is optional, so save the lead now: a visitor who leaves at the
      // email question still reaches the sheet. The answer re-sends the same
      // lead id, which updates that row instead of adding a new one.
      this.saveLead();
      return this.goTo('contact_email');
    }
    return this.completeContact(purpose);
  }

  private async completeContact(purpose: ContactPurpose) {
    const p = this.state.profile;
    const firstName = p.name.split(' ')[0];
    const open = isOfficeOpen(this.deps.now());
    const when = open ? 'shortly' : `first thing ${nextOpeningDay(this.deps.now())}`;
    this.set({ contactPurpose: null });

    switch (purpose) {
      case 'qualify':
      case 'seller':
        this.saveLead();
        this.set({ step: 'done' });
        await this.say([{ key: 'done_qualified', vars: { firstName, when } }]);
        return;
      case 'updates':
        this.saveLead();
        this.set({ step: 'done' });
        await this.say([{ key: 'done_updates', vars: { firstName } }]);
        return;
      case 'handoff':
        this.setProfile({ handoffRequested: true });
        this.markAnswered('handoff');
        this.saveLead();
        await this.say([
          open
            ? { key: 'handoff_open', vars: { firstName, phone: p.phone } }
            : { key: 'handoff_closed', vars: { firstName, phone: p.phone, nextDay: nextOpeningDay(this.deps.now()) } },
        ]);
        await this.offerResume();
        return;
      case 'viewing': {
        const l = getListing(p.viewingListingId);
        this.saveLead();
        await this.say([
          { key: 'viewing_confirmed', vars: { firstName, when, phone: p.phone, address: l?.address ?? 'the home' } },
        ]);
        await this.offerResume();
        return;
      }
    }
  }

  /** Visitor declined to share contact details — respect it, keep helping. */
  private async declineContact() {
    this.set({ contactPurpose: null, step: 'done', resumeStep: null });
    await this.say([{ key: 'all_set' }]);
  }

  // ── Detours: handoff & viewings ────────────────────────────────────────

  private rememberResumePoint() {
    const s = this.state;
    if (s.step === 'done' || s.step === 'resume_offer') return;
    this.set({
      resumeStep: s.step,
      resumePurpose: CONTACT_STEPS.includes(s.step) ? s.contactPurpose : null,
    });
  }

  private async startHandoff() {
    const p = this.state.profile;
    if (p.handoffRequested && p.phone) {
      await this.say([{ key: 'handoff_already', vars: { phone: p.phone } }]);
      await this.reprompt(true);
      return;
    }
    this.rememberResumePoint();
    await this.startContact('handoff');
  }

  private async offerResume() {
    const r = this.state.resumeStep;
    const resumable = r && (QUALIFYING_STEPS.includes(r) || CONTACT_STEPS.includes(r));
    if (!resumable) {
      this.set({ step: 'done', resumeStep: null, resumePurpose: null });
      return;
    }
    await this.goTo('resume_offer');
  }

  private async resumeFlow() {
    const step = this.state.resumeStep;
    const purpose = this.state.resumePurpose;
    this.set({ resumeStep: null, resumePurpose: null });
    if (!step) return;
    if (CONTACT_STEPS.includes(step)) return this.startContact(purpose ?? 'qualify');
    this.set({ step });
    await this.say(this.promptFor(step, true));
  }

  // ── Free-text questions ────────────────────────────────────────────────

  private async answerQuestion(question: string) {
    this.set({ typing: true });
    const result: AnswerResult = await this.deps.ask({
      question,
      voice: this.state.voice,
      history: this.history(),
      profile: this.profileForLLM(),
    });

    if (result.wantsHuman) return this.startHandoff();

    // Only show listings that really exist — the LLM can't invent a home.
    const ids = (result.listingIds ?? []).filter((id) => getListing(id)).slice(0, 3);

    if (result.confident && result.answer) {
      await this.sayText(result.answer, result.engine);
      if (ids.length) await this.showListings(ids);
    } else {
      this.logUnanswered(question);
      if (result.answer) await this.sayText(result.answer, result.engine);
      else await this.say([{ key: 'unsure_offer_human' }]);
      this.set({ extraReplies: this.state.profile.handoffRequested ? [] : [AGENT_REPLY] });
    }

    // A question can answer the open intent question by itself ("any 3 beds in
    // Cary under 450k?" means buying): take it and move on instead of asking
    // "buying, selling, or just browsing?" again.
    if (this.state.step === 'intent' && (await this.inferIntentFrom(question))) return;

    // Return the visitor to where they were in the flow.
    await this.reprompt(true);
  }

  private async inferIntentFrom(text: string): Promise<boolean> {
    const parsed = parseIntent(text);
    const intent = parsed.ok ? parsed.value : looksLikeHomeSearch(text) ? 'buyer' : null;
    if (!intent) return false;
    this.setProfile({ intent });
    this.markAnswered('intent');
    if (intent === 'buyer') {
      this.prefillBuyer(text);
      await this.advanceBuyer();
    } else {
      await this.goTo(intent === 'seller' ? 'seller_address' : 'browse_area');
    }
    return true;
  }

  private history(): HistoryItem[] {
    return this.transcript()
      .slice(-9, -1) // last few turns, excluding the question itself
      .map((l) => ({ role: l.role === 'bot' ? 'assistant' : 'user', content: l.text }));
  }

  private profileForLLM(): Record<string, string> {
    const p = this.state.profile;
    const out: Record<string, string> = {};
    if (p.intent !== 'unknown') out.intent = p.intent;
    if (p.area) out.area = p.area;
    if (p.budget) out.budget = p.budget;
    if (p.beds != null) out.beds = `${p.beds}+`;
    if (p.timeline) out.timeline = p.timeline;
    if (p.name) out.firstName = p.name.split(' ')[0];
    return out;
  }

  // ── Output helpers ─────────────────────────────────────────────────────

  private nextId() {
    this.msgSeq += 1;
    return `${this.state.conversationId}_${this.msgSeq}`;
  }

  private addUser(text: string) {
    this.set({
      messages: [...this.state.messages, { id: this.nextId(), role: 'user', kind: 'text', text, at: this.deps.now().toISOString() }],
    });
    this.persistConversation();
  }

  /** Typing indicator, a short pause, then the message. */
  private async say(parts: TemplateRef[]) {
    if (!parts.length) return;
    this.set({ typing: true });
    await sleep(this.deps.typingDelay(renderParts(parts, this.state.voice)));
    this.set({
      typing: false,
      messages: [...this.state.messages, { id: this.nextId(), role: 'bot', kind: 'template', parts, at: this.deps.now().toISOString() }],
    });
    this.persistConversation();
  }

  private async sayText(text: string, engine?: 'llm' | 'local') {
    this.set({ typing: true });
    await sleep(Math.min(600, this.deps.typingDelay(text)));
    this.set({
      typing: false,
      messages: [...this.state.messages, { id: this.nextId(), role: 'bot', kind: 'text', text, engine, at: this.deps.now().toISOString() }],
    });
    this.persistConversation();
  }

  private async showListings(listingIds: string[]) {
    if (!listingIds.length) return;
    this.set({
      messages: [...this.state.messages, { id: this.nextId(), role: 'bot', kind: 'listings', listingIds, at: this.deps.now().toISOString() }],
    });
    this.persistConversation();
  }

  private ensureStarted() {
    if (!this.state.started) this.set({ started: true, startedAt: this.deps.now().toISOString() });
  }

  // ── Persistence & lead delivery ────────────────────────────────────────

  private markAnswered(step: string) {
    if (!this.state.answered.includes(step)) this.set({ answered: [...this.state.answered, step] });
  }

  private persistConversation() {
    if (!this.deps.persist) return;
    const s = this.state;
    const record: ConversationRecord = {
      id: s.conversationId,
      startedAt: s.startedAt,
      updatedAt: this.deps.now().toISOString(),
      voice: s.voice,
      intent: s.profile.intent,
      steps: s.answered,
      contactCaptured: Boolean(s.profile.phone),
      leadId: s.leadSaved ? s.conversationId : null,
      lines: this.transcript(),
    };
    storage.saveConversation(record);
  }

  /** Saves locally right away, then sends to the backend (Sheet + CRM) in the background. */
  private saveLead() {
    const lead = buildLeadRecord({
      conversationId: this.state.conversationId,
      profile: this.state.profile,
      lines: this.transcript(),
      voice: this.state.voice,
    });
    this.set({ leadSaved: true });
    if (this.deps.persist) {
      storage.saveLead(lead);
      this.persistConversation();
    }
    // The same lead can be sent twice (before and after the email question).
    // Send in order, so the sheet row always ends with the newest details.
    const send = this.submitQueue.then(() => this.deps.submit(lead));
    this.submitQueue = send.catch(() => undefined);
    if (!this.deps.persist) return;
    void send.then(
      (res) => {
        storage.patchLead(lead.id, {
          summary: res.summary || lead.summary,
          delivery: { ...res.delivery, at: new Date().toISOString() },
        });
      },
      () => undefined,
    );
  }

  private logUnanswered(question: string) {
    if (!this.deps.persist) return;
    storage.addUnanswered({
      id: storage.newId('q'),
      question,
      at: this.deps.now().toISOString(),
      conversationId: this.state.conversationId,
    });
  }
}

/** "3 bed homes in Cary", "condos under 400k": a visitor shopping for a home. */
function looksLikeHomeSearch(text: string): boolean {
  const t = text.toLowerCase();
  return /\b\d+\s*-?\s*(bed|beds|bedroom|bedrooms|br|bd)\b/.test(t) ||
    /\b(homes?|houses?|condos?|townhomes?|townhouses?)\b.*\b(for sale|under|below|available|in)\b/.test(t);
}
