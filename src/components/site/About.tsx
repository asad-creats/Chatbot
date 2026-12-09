import { Handshake, MapPinned, PhoneCall } from 'lucide-react';
import { useChat } from '../../context/ChatContext';

const POINTS = [
  { icon: MapPinned, title: 'Five Triangle towns', text: 'Raleigh, Cary, Apex, Durham and Wake Forest — we live and work here.' },
  { icon: Handshake, title: 'Buyers and sellers', text: 'From your first viewing to closing day, and free valuations when you sell.' },
  { icon: PhoneCall, title: 'Real people, fast', text: 'Ask our assistant anything, then talk to a local agent — usually the same day.' },
];

export function About() {
  const { openChat } = useChat();
  return (
    <section id="about" aria-labelledby="about-title" className="scroll-mt-16 bg-navy text-white">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:px-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">About us</p>
          <h2 id="about-title" className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-4xl">
            Local agents who know every cul-de-sac.
          </h2>
          <p className="mt-5 max-w-xl text-white/80">
            Triangle Homes is an independent agency based in downtown Raleigh. We keep things simple: honest pricing
            advice, clear fees agreed up front, and an agent who picks up the phone.
          </p>
          <button
            type="button"
            onClick={() => openChat()}
            className="mt-8 rounded-lg bg-gold px-6 py-3 text-sm font-semibold text-navy transition hover:brightness-105"
          >
            Ask our assistant
          </button>
        </div>
        <ul className="grid gap-6">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4 rounded-xl bg-white/5 p-5 ring-1 ring-white/10">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gold/15">
                <Icon className="h-5 w-5 text-gold" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-semibold">{title}</span>
                <span className="mt-1 block text-sm text-white/75">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
