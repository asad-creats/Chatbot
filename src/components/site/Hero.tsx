import { SearchBar, type SearchFilters } from './SearchBar';

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=2000&q=75';

export function Hero({ onSearch }: { onSearch: (f: SearchFilters) => void }) {
  return (
    <section aria-labelledby="hero-title" className="relative">
      <div className="relative h-[520px] overflow-hidden sm:h-[600px]">
        <img src={HERO_IMAGE} alt="" className="absolute inset-0 h-full w-full object-cover" fetchPriority="high" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy/90 via-navy/60 to-navy/10" aria-hidden="true" />
        <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-center px-4 pb-16 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold">
            Raleigh · Cary · Apex · Durham · Wake Forest
          </p>
          <h1 id="hero-title" className="mt-4 max-w-2xl font-display text-4xl leading-[1.1] font-semibold text-white sm:text-6xl">
            Find your place in the Triangle
          </h1>
          <p className="mt-5 max-w-xl text-lg text-white/85">
            Local agents, honest advice and homes across North Carolina’s Research Triangle — from downtown condos
            to family homes with room to grow.
          </p>
        </div>
      </div>
      <div className="relative z-10 mx-auto -mt-20 max-w-5xl px-4 sm:-mt-16 sm:px-6">
        <SearchBar onSearch={onSearch} />
      </div>
    </section>
  );
}
