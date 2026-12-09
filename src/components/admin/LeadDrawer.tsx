import { Mail, Phone, Sparkles, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ConversationRecord, LeadRecord, TranscriptLine } from '../../types';
import { ScoreBadge } from './ScoreBadge';
import { fullDate } from '../../lib/format';

/** Parses "[10:42 AM] Bot: text" lines when no structured transcript exists. */
function parseTranscript(text: string): TranscriptLine[] {
  return text
    .split('\n')
    .map((line) => /^\[(.+?)\] (Bot|Visitor): (.*)$/.exec(line))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .map((m) => ({ role: m[2] === 'Bot' ? 'bot' : 'user', text: m[3], at: m[1] }));
}

const DELIVERY_LABEL: Record<string, string> = {
  sent: 'Delivered',
  skipped: 'Not configured',
  error: 'Failed',
  'local-only': 'Saved locally (backend offline)',
  seeded: 'Demo data',
};

export function LeadDrawer({ lead, conversation, onClose }: { lead: LeadRecord; conversation?: ConversationRecord; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  const lines = conversation?.lines.length ? conversation.lines : parseTranscript(lead.transcript);
  const fields: [string, string][] = [
    ['Intent', lead.intent],
    ['Area', lead.area],
    ['Budget', lead.budget],
    ['Beds', lead.beds],
    ['Timeline', lead.timeline],
    ['Pre-approved / cash', lead.preApproved],
    ['Property to sell', [lead.propertyAddress, lead.propertyType].filter(Boolean).join(' · ')],
    ['Valuation', lead.hadValuation],
    ['Viewing request', lead.viewingRequest],
    ['Handoff requested', lead.handoffRequested],
    ['Brand voice', lead.voice],
    ['Source', lead.source],
    ['Received', fullDate(lead.timestamp)],
    ['Google Sheet', DELIVERY_LABEL[lead.delivery?.sheet ?? ''] ?? 'Pending'],
    ['Follow Up Boss', DELIVERY_LABEL[lead.delivery?.crm ?? ''] ?? 'Pending'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-navy-900/40" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-title"
        className="relative flex h-full w-full max-w-xl animate-fade-up flex-col bg-white shadow-float"
      >
        <header className="flex items-start gap-3 border-b border-slate-100 p-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="lead-title" className="font-display text-2xl font-semibold text-navy">{lead.name}</h2>
              <ScoreBadge score={lead.score} />
            </div>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              <a className="flex items-center gap-1 hover:text-navy" href={`tel:${lead.phone.replace(/\D/g, '')}`}><Phone className="h-3.5 w-3.5" aria-hidden="true" />{lead.phone}</a>
              {lead.email && <a className="flex items-center gap-1 hover:text-navy" href={`mailto:${lead.email}`}><Mail className="h-3.5 w-3.5" aria-hidden="true" />{lead.email}</a>}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close lead details">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="thin-scroll flex-1 overflow-y-auto p-5">
          <div className="rounded-xl bg-gold-light/60 p-4 ring-1 ring-gold/30">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gold-dark">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> AI summary
            </p>
            <p className="mt-1 text-sm text-slate-800">{lead.summary}</p>
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {fields.filter(([, v]) => v).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="font-medium text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>

          <h3 className="mt-8 mb-3 text-sm font-semibold text-navy">Full transcript</h3>
          <ol className="space-y-2.5">
            {lines.map((l, i) => (
              <li key={i} className={`flex ${l.role === 'user' ? 'justify-end' : ''}`}>
                <p
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap ${
                    l.role === 'user' ? 'rounded-br-md bg-navy text-white' : 'rounded-bl-md bg-bubble text-slate-800'
                  }`}
                >
                  <span className="sr-only">{l.role === 'user' ? 'Visitor: ' : 'Bot: '}</span>
                  {l.text}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </div>
  );
}
