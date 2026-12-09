import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AREAS } from '../../chat/knowledge';

export interface SearchFilters {
  area: string;
  maxPrice: string; // '' | number as string
  beds: string;
}

const PRICE_OPTIONS = [
  { value: '', label: 'Any price' },
  { value: '300000', label: 'Under $300k' },
  { value: '500000', label: 'Under $500k' },
  { value: '750000', label: 'Under $750k' },
];

const selectClass =
  'w-full appearance-none rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 focus:border-navy';

export function SearchBar({ onSearch }: { onSearch: (f: SearchFilters) => void }) {
  const [f, setF] = useState<SearchFilters>({ area: '', maxPrice: '', beds: '' });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(f);
  };

  return (
    <form
      onSubmit={submit}
      role="search"
      aria-label="Search homes"
      className="grid gap-3 rounded-2xl bg-white p-4 shadow-float sm:grid-cols-2 sm:p-5 lg:grid-cols-[1fr_1fr_1fr_auto]"
    >
      <label className="block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Location</span>
        <select className={selectClass} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>
          <option value="">All Triangle areas</option>
          {AREAS.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Price</span>
        <select className={selectClass} value={f.maxPrice} onChange={(e) => setF({ ...f, maxPrice: e.target.value })}>
          {PRICE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Bedrooms</span>
        <select className={selectClass} value={f.beds} onChange={(e) => setF({ ...f, beds: e.target.value })}>
          <option value="">Any</option>
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>{n}+ beds</option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        className="flex items-center justify-center gap-2 self-end rounded-lg bg-gold px-6 py-3 text-sm font-semibold text-navy transition hover:brightness-105 sm:col-span-2 lg:col-span-1"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        Search homes
      </button>
    </form>
  );
}
