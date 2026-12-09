import { Bath, BedDouble, MapPin, Ruler } from 'lucide-react';
import type { Listing } from '../../types';
import { formatPrice, TYPE_LABEL } from '../../chat/knowledge';
import { useChat } from '../../context/ChatContext';
import { SafeImage } from '../SafeImage';

export function ListingCard({ listing }: { listing: Listing }) {
  const { bookViewing, ask } = useChat();
  const l = listing;
  return (
    <article className="group flex flex-col overflow-hidden rounded-xl bg-white shadow-card ring-1 ring-slate-100 transition hover:-translate-y-0.5 hover:shadow-soft">
      <div className="relative aspect-[4/3] overflow-hidden">
        <SafeImage
          src={l.image}
          alt={`${TYPE_LABEL[l.type]} at ${l.address}, ${l.city}`}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-navy shadow-sm">
          {TYPE_LABEL[l.type]}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="font-display text-2xl font-semibold text-navy">{formatPrice(l.price)}</p>
        <h3 className="mt-1 font-medium text-slate-900">{l.address}</h3>
        <p className="flex items-center gap-1 text-sm text-slate-600">
          <MapPin className="h-3.5 w-3.5 text-gold-dark" aria-hidden="true" />
          {l.city}, NC {l.zip}
        </p>
        <ul className="mt-4 flex gap-4 text-sm text-slate-700" aria-label="Key facts">
          <li className="flex items-center gap-1.5"><BedDouble className="h-4 w-4 text-slate-500" aria-hidden="true" />{l.beds} bd</li>
          <li className="flex items-center gap-1.5"><Bath className="h-4 w-4 text-slate-500" aria-hidden="true" />{l.baths} ba</li>
          <li className="flex items-center gap-1.5"><Ruler className="h-4 w-4 text-slate-500" aria-hidden="true" />{l.sqft.toLocaleString('en-US')} sq ft</li>
        </ul>
        <p className="mt-3 line-clamp-2 text-sm text-slate-600">{l.description}</p>
        <div className="mt-auto flex gap-2 pt-5">
          <button
            type="button"
            onClick={() => bookViewing(l.id)}
            className="flex-1 rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-700"
            aria-label={`Book a viewing of ${l.address}`}
          >
            Book a viewing
          </button>
          <button
            type="button"
            onClick={() => ask(`Tell me more about ${l.address}`)}
            className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-navy transition hover:border-navy"
            aria-label={`Ask the assistant about ${l.address}`}
          >
            Ask
          </button>
        </div>
      </div>
    </article>
  );
}
