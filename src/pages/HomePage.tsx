import { useMemo, useState } from 'react';
import { Header } from '../components/site/Header';
import { Hero } from '../components/site/Hero';
import { ListingGrid } from '../components/site/ListingGrid';
import { About } from '../components/site/About';
import { Footer } from '../components/site/Footer';
import { ChatWidget } from '../components/chat/ChatWidget';
import type { SearchFilters } from '../components/site/SearchBar';
import { LISTINGS } from '../chat/knowledge';
import { filterListings } from '../chat/matching';

export default function HomePage() {
  const [filters, setFilters] = useState<SearchFilters | null>(null);

  const listings = useMemo(() => {
    if (!filters) return LISTINGS.filter((l) => l.featured).slice(0, 6);
    return filterListings({
      area: filters.area || null,
      maxPrice: filters.maxPrice ? Number(filters.maxPrice) : null,
      minBeds: filters.beds ? Number(filters.beds) : null,
    }).sort((a, b) => a.price - b.price);
  }, [filters]);

  const search = (f: SearchFilters) => {
    setFilters(f);
    requestAnimationFrame(() => document.getElementById('homes')?.scrollIntoView({ behavior: 'smooth' }));
  };

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>
      <div id="top" />
      <Header />
      <main id="main">
        <Hero onSearch={search} />
        <ListingGrid listings={listings} searching={filters !== null} onClear={() => setFilters(null)} />
        <About />
      </main>
      <Footer />
      <ChatWidget />
    </>
  );
}
