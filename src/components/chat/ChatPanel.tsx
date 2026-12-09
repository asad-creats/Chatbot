import { Headset, RotateCcw, Send, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { StepId } from '../../chat/engine';
import type { Voice } from '../../types';
import { useChat, useChatState } from '../../context/ChatContext';
import { LogoMark } from '../Logo';
import { MessageList } from './MessageList';

const PLACEHOLDER: Partial<Record<StepId, string>> = {
  buyer_budget: 'Pick an option or type e.g. “400k”',
  contact_name: 'Your name',
  contact_phone: 'e.g. (919) 555-0142',
  contact_email: 'you@example.com (optional)',
  seller_address: 'Street address or town',
  area_other: 'Town or neighborhood',
};

export function ChatPanel({ onClose, autoFocus }: { onClose: () => void; autoFocus: boolean }) {
  const { engine } = useChat();
  const state = useChatState();
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const replies = engine.quickReplies();

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [state.messages.length, state.typing, replies.length]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    void engine.send(text);
    setText('');
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  const step = state.step;
  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby="chat-title"
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-50 flex animate-pop flex-col overflow-hidden bg-white sm:inset-auto sm:right-6 sm:bottom-24 sm:h-[min(640px,calc(100vh-8rem))] sm:w-[380px] sm:rounded-2xl sm:shadow-float sm:ring-1 sm:ring-slate-200"
    >
      {/* Header: logo, name, online status */}
      <header className="flex items-center gap-3 bg-navy px-4 py-3 text-white">
        <LogoMark className="h-10 w-10 rounded-[10px] ring-1 ring-white/25" />
        <div className="min-w-0 flex-1">
          <h2 id="chat-title" className="font-display text-lg leading-tight font-semibold">Triangle Homes</h2>
          <p className="flex items-center gap-1.5 text-xs text-white/80">
            <span className="h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-400/30" aria-hidden="true" />
            Online · replies instantly
          </p>
        </div>
        <button
          type="button"
          onClick={() => void engine.restart()}
          className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
          aria-label="Start a new conversation"
          title="Start over"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
          aria-label="Close chat"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {/* Toolbar: brand voice switcher + always-visible human handoff */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          Brand voice
          <select
            value={state.voice}
            onChange={(e) => engine.setVoice(e.target.value as Voice)}
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-navy"
          >
            <option value="luxury">Luxury</option>
            <option value="friendly">Friendly</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => void engine.talkToAgent()}
          className="flex items-center gap-1.5 rounded-full border border-navy/20 bg-white px-3 py-1.5 text-xs font-semibold text-navy transition hover:border-navy hover:bg-navy hover:text-white"
        >
          <Headset className="h-3.5 w-3.5" aria-hidden="true" />
          Talk to an agent
        </button>
      </div>

      {/* Conversation */}
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        className="thin-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4"
      >
        <MessageList replies={replies} />
      </div>

      {/* Composer */}
      <form onSubmit={submit} className="flex items-center gap-2 border-t border-slate-100 px-3 pt-3">
        <label htmlFor="chat-input" className="sr-only">
          Type a message or ask a question
        </label>
        <input
          id="chat-input"
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          autoComplete="off"
          inputMode={step === 'contact_phone' ? 'tel' : step === 'contact_email' ? 'email' : 'text'}
          placeholder={PLACEHOLDER[step] ?? 'Type a message or ask a question…'}
          className="min-w-0 flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-500 focus:border-navy focus:bg-white"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy text-white transition hover:bg-navy-700 disabled:opacity-40"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
      <p className="px-4 pt-1.5 pb-2.5 text-center text-[11px] text-slate-500">
        AI assistant · answers from our listings · never share SSNs or card numbers
      </p>
    </section>
  );
}
