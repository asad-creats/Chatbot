import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Logo } from '../Logo';
import { AGENCY } from '../../chat/knowledge';

export function Footer() {
  return (
    <footer id="contact" className="scroll-mt-16 border-t border-slate-100 bg-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
        <div>
          <Logo />
          <p className="mt-4 text-sm text-slate-600">{AGENCY.tagline}. Homes for sale across North Carolina’s Research Triangle.</p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-navy">Visit or call</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />{AGENCY.address}</li>
            <li className="flex gap-2"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" /><a href={`tel:${AGENCY.phone.replace(/\D/g, '')}`}>{AGENCY.phone}</a></li>
            <li className="flex gap-2"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" /><a href={`mailto:${AGENCY.email}`}>{AGENCY.email}</a></li>
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-navy">Office hours</h2>
          <p className="mt-3 flex gap-2 text-sm text-slate-600">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-dark" aria-hidden="true" />
            Mon–Sat, 9am–6pm ET<br />Closed Sundays
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-navy">Areas we serve</h2>
          <ul className="mt-3 space-y-1 text-sm text-slate-600">
            {AGENCY.areasServed.map((a) => <li key={a}>{a}</li>)}
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-100">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-slate-500 sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} Triangle Homes is a fictional agency built as a portfolio demo. Listings are not real. Photos: Unsplash.</p>
          <Link to="/admin" className="font-medium text-navy underline underline-offset-4">Lead dashboard (admin demo)</Link>
        </div>
      </div>
    </footer>
  );
}
