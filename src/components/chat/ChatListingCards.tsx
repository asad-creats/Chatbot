import type { Listing } from '../../types';
import { formatPrice, getListing } from '../../chat/knowledge';
import { useChat } from '../../context/ChatContext';
import { SafeImage } from '../SafeImage';

/** Horizontally scrollable listing cards shown inside the chat. */
export function ChatListingCards({ listingIds }: { listingIds: string[] }) {
  const { engine } = useChat();
  const listings = listingIds.map(getListing).filter((l): l is Listing => Boolean(l));
  return (
    <ul className="thin-scroll -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2" aria-label="Matching homes">
      {listings.map((l) => (
        <li
          key={l.id}
          className={`${listings.length === 1 ? 'w-full' : 'w-[214px]'} shrink-0 snap-start overflow-hidden rounded-xl bg-white shadow-card ring-1 ring-slate-100`}
        >
          <SafeImage src={l.image.replace('w=1200', 'w=500')} alt={`${l.address}, ${l.city}`} className="h-28 w-full object-cover" />
          <div className="p-3">
            <p className="font-display text-lg font-semibold leading-tight text-navy">{formatPrice(l.price)}</p>
            <p className="mt-0.5 text-xs text-slate-600">
              {l.beds} bd · {l.baths} ba · {l.sqft.toLocaleString('en-US')} sq ft
            </p>
            <p className="mt-1 truncate text-xs font-medium text-slate-800" title={`${l.address}, ${l.city}`}>
              {l.address}, {l.city}
            </p>
            <button
              type="button"
              onClick={() => void engine.bookViewing(l.id)}
              className="mt-3 w-full rounded-lg bg-navy py-2 text-xs font-semibold text-white transition hover:bg-navy-700"
              aria-label={`Book a viewing of ${l.address}`}
            >
              Book a viewing
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
