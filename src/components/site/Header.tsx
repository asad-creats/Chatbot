import { Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Logo } from '../Logo';
import { AGENCY } from '../../chat/knowledge';

export function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a href="#top" aria-label="Triangle Homes, back to top">
          <Logo />
        </a>
        <nav aria-label="Main" className="hidden items-center gap-8 text-sm font-medium text-slate-700 md:flex">
          <a className="hover:text-navy" href="#homes">Homes for sale</a>
          <a className="hover:text-navy" href="#about">About us</a>
          <a className="hover:text-navy" href="#contact">Contact</a>
        </nav>
        <div className="flex items-center gap-3">
          <a
            href={`tel:${AGENCY.phone.replace(/\D/g, '')}`}
            className="hidden items-center gap-2 text-sm font-semibold text-navy sm:flex"
          >
            <Phone className="h-4 w-4 text-gold-dark" aria-hidden="true" />
            {AGENCY.phone}
          </a>
          <Link
            to="/admin"
            className="rounded-full border border-navy/15 px-4 py-2 text-sm font-medium text-navy transition hover:border-navy hover:bg-navy hover:text-white"
          >
            Admin demo
          </Link>
        </div>
      </div>
    </header>
  );
}
