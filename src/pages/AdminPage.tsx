/**
 * /admin — evidence for "test and refine from conversation data".
 * Reads everything from localStorage, so it works with no backend.
 */
import {
  ArrowLeft,
  CircleHelp,
  Download,
  Flame,
  Headset,
  MessagesSquare,
  RotateCcw,
  Search,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../components/Logo';
import { ScoreBadge } from '../components/admin/ScoreBadge';
import { Funnel } from '../components/admin/Funnel';
import { LeadDrawer } from '../components/admin/LeadDrawer';
import { loadConversations, loadLeads, loadUnanswered, STORAGE_EVENT } from '../lib/storage';
import { ensureSeeded, resetToSeed } from '../lib/seed';
import { groupQuestions, headlineFunnel, questionDropOff, type Segment } from '../lib/analytics';
import { download, timeAgo, toCsv } from '../lib/format';
import { getBackendStatus, type BackendStatus } from '../chat/api';
import type { Intent, LeadRecord, Score } from '../types';

/** What we'd try next if a given question is the weakest — the "refine" half. */
const REFINE_TIPS: Record<string, string> = {
  buyer_area: 'Add a “Not sure yet” option, or let visitors pick several areas.',
  buyer_budget: 'Add a “Not sure yet” button, or ask for a comfortable monthly payment instead of a price.',
  buyer_beds: 'Merge bedrooms into the budget question to shorten the flow.',
  buyer_timeline: 'Reassure that there’s no pressure — “just exploring” is a valid answer.',
  buyer_preapproved: 'Explain why we ask and link the pre-approval FAQ right in the question.',
  contact_name: 'Show the matching homes first and offer “email me these” as a lighter first step.',
  contact_phone: 'Offer text-message or email-only follow-up for visitors who won’t share a phone number.',
  seller_address: 'Ask for the town first and the full address later.',
  seller_type: 'Pre-fill the property type from the address when possible.',
  seller_timeline: 'Add “Just curious what it’s worth” as an option.',
  seller_valuation: 'Lead with the free valuation offer before asking.',
};

const INTENT_LABEL: Record<Intent, string> = { buyer: 'Buyer', seller: 'Seller', browser: 'Browsing', unknown: 'Unknown' };

function useStoredData() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    ensureSeeded();
    setVersion((v) => v + 1);
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(STORAGE_EVENT, bump);
    window.addEventListener('storage', bump); // other tabs (e.g. chatting on the site)
    return () => {
      window.removeEventListener(STORAGE_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);
  return useMemo(
    () => ({ conversations: loadConversations(), leads: loadLeads(), unanswered: loadUnanswered(), version }),
    [version],
  );
}

function Card({ title, subtitle, action, children, className = '' }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl bg-white p-5 shadow-card ring-1 ring-slate-100 sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-navy">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Stat({ icon: Icon, label, value, note }: { icon: typeof Users; label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-card ring-1 ring-slate-100">
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <Icon className="h-4 w-4 text-gold-dark" aria-hidden="true" />
        {label}
      </p>
      <p className="mt-2 font-display text-3xl font-semibold text-navy tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </div>
  );
}

function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
            value === o.value ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function IntegrationPill({ ok, label, detail }: { ok: boolean | null; label: string; detail: string }) {
  const dot = ok == null ? 'bg-slate-300' : ok ? 'bg-emerald-500' : 'bg-amber-500';
  return (
    <li className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
      <span className="font-semibold text-slate-800">{label}</span>
      <span className="text-slate-500">{detail}</span>
    </li>
  );
}

export default function AdminPage() {
  const { conversations, leads, unanswered } = useStoredData();
  const [segment, setSegment] = useState<Segment>('all');
  const [path, setPath] = useState<'buyer' | 'seller'>('buyer');
  const [scoreFilter, setScoreFilter] = useState<'all' | Score>('all');
  const [intentFilter, setIntentFilter] = useState<'all' | Intent>('all');
  const [query, setQuery] = useState('');
  const [openLead, setOpenLead] = useState<LeadRecord | null>(null);
  const [backend, setBackend] = useState<BackendStatus | null | undefined>(undefined);

  useEffect(() => {
    document.title = 'Lead dashboard · Triangle Homes';
    getBackendStatus().then(setBackend);
  }, []);

  const funnel = useMemo(() => headlineFunnel(conversations, segment), [conversations, segment]);
  const funnelWeakest = useMemo(() => {
    const w = funnel.slice(1).reduce((a, b) => ((b.dropOff ?? 0) > (a.dropOff ?? 0) ? b : a), funnel[1]);
    return w && (w.dropOff ?? 0) > 0 ? w.id : null;
  }, [funnel]);
  const dropOff = useMemo(() => questionDropOff(conversations, path), [conversations, path]);
  const weakest = dropOff.steps.find((s) => s.id === dropOff.weakestId);
  const questions = useMemo(() => groupQuestions(unanswered), [unanswered]);

  const sortedLeads = useMemo(() => [...leads].sort((a, b) => b.timestamp.localeCompare(a.timestamp)), [leads]);
  const filtered = sortedLeads.filter(
    (l) =>
      (scoreFilter === 'all' || l.score === scoreFilter) &&
      (intentFilter === 'all' || l.intent === intentFilter) &&
      (!query || `${l.name} ${l.phone} ${l.email} ${l.area} ${l.summary}`.toLowerCase().includes(query.toLowerCase())),
  );
  const countBy = (s: Score) => leads.filter((l) => l.score === s).length;

  const closeDrawer = useCallback(() => setOpenLead(null), []);

  const exportLeads = () => {
    const cols = ['timestamp', 'name', 'phone', 'email', 'intent', 'area', 'budget', 'beds', 'timeline', 'preApproved', 'score', 'source', 'handoffRequested', 'summary', 'transcript'];
    download(`triangle-homes-leads-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(filtered as unknown as Record<string, unknown>[], cols));
  };
  const exportQuestions = () =>
    download('unanswered-questions.csv', toCsv(questions as unknown as Record<string, unknown>[], ['question', 'count', 'last']));

  const reset = () => {
    if (window.confirm('Replace all stored chats and leads in this browser with the demo seed data?')) resetToSeed();
  };

  const conversion = conversations.length ? Math.round((leads.length / conversations.length) * 100) : 0;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Link to="/" aria-label="Back to the Triangle Homes website"><Logo /></Link>
            <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
            <div>
              <h1 className="text-sm font-semibold text-navy">Chatbot lead dashboard</h1>
              <p className="text-xs text-slate-500">Demo data · stored in this browser</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={reset} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-navy hover:text-navy">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset demo data
            </button>
            <Link to="/" className="flex items-center gap-1.5 rounded-lg bg-navy px-3 py-2 text-xs font-semibold text-white hover:bg-navy-700">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to site
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Integrations */}
        <ul className="flex flex-wrap gap-2" aria-label="Integration status">
          {backend === undefined ? (
            <IntegrationPill ok={null} label="Backend" detail="checking…" />
          ) : backend === null ? (
            <IntegrationPill ok={false} label="Backend offline" detail="bot answers from local data; leads saved in this browser" />
          ) : (
            <>
              <IntegrationPill ok={backend.llm} label="LLM" detail={backend.llm ? `${backend.provider} · ${backend.model}` : 'no API key – offline answers'} />
              <IntegrationPill ok={backend.sheet} label="Google Sheet" detail={backend.sheet ? 'connected' : 'not configured'} />
              <IntegrationPill ok={backend.crm} label="Follow Up Boss" detail={backend.crm ? 'connected' : 'optional · not configured'} />
            </>
          )}
        </ul>

        {/* Headline numbers */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Stat icon={MessagesSquare} label="Chats started" value={conversations.length} />
          <Stat icon={Users} label="Leads captured" value={leads.length} note={`${conversion}% of chats`} />
          <Stat icon={Flame} label="HOT leads" value={countBy('HOT')} note={`${countBy('WARM')} warm · ${countBy('COLD')} cold`} />
          <Stat icon={Headset} label="Agent call requests" value={leads.filter((l) => l.handoffRequested === 'yes').length} />
          <Stat icon={CircleHelp} label="Unanswered questions" value={unanswered.length} note={`${questions.length} distinct`} />
        </div>

        {/* Funnel + question drop-off */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card
            title="Conversion funnel"
            subtitle="Each step counts visitors who also passed every earlier step."
            action={
              <Tabs
                label="Funnel segment"
                value={segment}
                onChange={setSegment}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'buyer', label: 'Buyers' },
                  { value: 'seller', label: 'Sellers' },
                  { value: 'browser', label: 'Browsing' },
                ]}
              />
            }
          >
            <Funnel steps={funnel} weakestId={funnelWeakest} />
          </Card>

          <Card
            title="Drop-off by question"
            subtitle="Where visitors stop answering — fix the weakest question first."
            action={
              <Tabs
                label="Flow"
                value={path}
                onChange={setPath}
                options={[
                  { value: 'buyer', label: 'Buyer flow' },
                  { value: 'seller', label: 'Seller flow' },
                ]}
              />
            }
          >
            {weakest && (
              <div className="mb-4 flex gap-3 rounded-lg bg-red-50 p-3 text-sm ring-1 ring-red-100">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <p className="text-slate-800">
                  <span className="font-semibold text-red-800">Weakest question: “{weakest.label}”</span> — {weakest.dropOff}% of visitors who
                  reached it left.{' '}
                  {REFINE_TIPS[weakest.id] && <span className="text-slate-600">Next test: {REFINE_TIPS[weakest.id]}</span>}
                </p>
              </div>
            )}
            <Funnel steps={dropOff.steps} weakestId={dropOff.weakestId} />
          </Card>
        </div>

        {/* Leads table */}
        <Card
          title="Leads"
          subtitle="Click a lead to read the full transcript."
          action={
            <button type="button" onClick={exportLeads} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-navy hover:border-navy">
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </button>
          }
        >
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Tabs
              label="Filter by score"
              value={scoreFilter}
              onChange={setScoreFilter}
              options={[
                { value: 'all', label: `All (${leads.length})` },
                { value: 'HOT', label: `Hot (${countBy('HOT')})` },
                { value: 'WARM', label: `Warm (${countBy('WARM')})` },
                { value: 'COLD', label: `Cold (${countBy('COLD')})` },
              ]}
            />
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              Intent
              <select
                value={intentFilter}
                onChange={(e) => setIntentFilter(e.target.value as 'all' | Intent)}
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-navy"
              >
                <option value="all">All intents</option>
                <option value="buyer">Buyers</option>
                <option value="seller">Sellers</option>
                <option value="browser">Browsing</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
            <label className="relative ml-auto block w-full sm:w-64">
              <span className="sr-only">Search leads</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, phone, area…"
                className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm"
              />
            </label>
          </div>

          <div className="thin-scroll -mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[860px] text-left text-sm">
              <caption className="sr-only">Leads captured by the chatbot, newest first</caption>
              <thead className="border-y border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold sm:px-6">Lead</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Score</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Intent</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Looking for</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Timeline</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Agent call</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Summary</th>
                  <th scope="col" className="px-5 py-3 font-semibold sm:px-6">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((l) => (
                  <tr key={l.id} onClick={() => setOpenLead(l)} className="cursor-pointer align-top transition hover:bg-navy-50/60">
                    <td className="px-5 py-3 sm:px-6">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenLead(l);
                        }}
                        className="text-left font-semibold text-navy underline-offset-4 hover:underline"
                        aria-label={`Open transcript for ${l.name}`}
                      >
                        {l.name}
                      </button>
                      <span className="block text-xs text-slate-500">{l.phone}</span>
                    </td>
                    <td className="px-3 py-3"><ScoreBadge score={l.score} /></td>
                    <td className="px-3 py-3 text-slate-700">{INTENT_LABEL[l.intent]}</td>
                    <td className="px-3 py-3 text-slate-700">
                      {l.intent === 'seller'
                        ? [l.propertyType, l.propertyAddress].filter(Boolean).join(' · ')
                        : [l.area, l.budget, l.beds && `${l.beds} bd`].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700">{l.timeline || '—'}</td>
                    <td className="px-3 py-3">
                      {l.handoffRequested === 'yes' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-gold-light px-2 py-0.5 text-xs font-semibold text-navy">
                          <Headset className="h-3 w-3" aria-hidden="true" /> Yes
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">No</span>
                      )}
                    </td>
                    <td className="max-w-xs px-3 py-3 text-xs text-slate-600"><span className="line-clamp-2">{l.summary}</span></td>
                    <td className="px-5 py-3 text-xs whitespace-nowrap text-slate-500 sm:px-6">{timeAgo(l.timestamp)}</td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-6 py-10 text-center text-slate-500">No leads match these filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Unanswered questions */}
        <Card
          title="Questions the bot couldn’t answer"
          subtitle="Answer these in src/data/faq.json to close the gaps — most-asked first."
          action={
            <button type="button" onClick={exportQuestions} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-navy hover:border-navy">
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </button>
          }
        >
          {questions.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing yet — every question so far was answered from the listings and FAQ.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {questions.map((q) => (
                <li key={q.question} className="flex items-center gap-4 py-3">
                  <span
                    className={`flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-bold tabular-nums ${q.count > 1 ? 'bg-navy text-white' : 'bg-slate-100 text-slate-700'}`}
                    aria-label={`Asked ${q.count} ${q.count === 1 ? 'time' : 'times'}`}
                  >
                    {q.count}×
                  </span>
                  <span className="flex-1 text-sm text-slate-800">{q.question}</span>
                  <span className="text-xs whitespace-nowrap text-slate-500">{timeAgo(q.last)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </main>

      {openLead && (
        <LeadDrawer lead={openLead} conversation={conversations.find((c) => c.id === openLead.id)} onClose={closeDrawer} />
      )}
    </div>
  );
}
