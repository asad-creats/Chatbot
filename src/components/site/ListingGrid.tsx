import { MessageCircle } from 'lucide-react';
import type { Listing } from '../../types';
import { ListingCard } from './ListingCard';
import { useChat } from '../../context/ChatContext';

interface Props {
  listings: Listing[];
  searching: boolean;
  onClear: () => void;
}

export function ListingGrid({ listings, searching, onClear }: Props) {
  const { openChat } = useChat();
  return (
    <section id="homes" aria-labelledby="homes-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-20 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-dark">
            {searching ? 'Search results' : 'Hand-picked'}
          </p>
          <h2 id="homes-title" className="mt-2 font-display text-3xl font-semibold text-navy sm:text-4xl">
            {searching ? `${listings.length} ${listings.length === 1 ? 'home matches' : 'homes match'} your search` : 'Featured homes'}
          </h2>
        </div>
        {searching && (
          <button type="button" onClick={onClear} className="text-sm font-semibold text-navy underline underline-offset-4">
            Clear search
          </button>
        )}
      </div>

      {listings.length > 0 ? (
        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((l) => (
            <ListingCard key={l.id} listing={l} />
          ))}
        </div>
      ) : (
        <div className="mt-10 rounded-xl bg-navy-50 p-10 text-center">
          <p className="font-display text-2xl text-navy">Nothing matches just yet.</p>
          <p className="mt-2 text-slate-600">New homes come to market every week — our assistant can set up alerts for you.</p>
          <button
            type="button"
            onClick={() => openChat()}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-navy px-5 py-3 text-sm font-semibold text-white"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> Chat with us
          </button>
        </div>
      )}
    </section>
  );
}
