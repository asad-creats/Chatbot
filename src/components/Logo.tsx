/** Triangle Homes mark: a gold roofline over a white house on navy. */
export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="14" fill="#0F2A44" />
      <path d="M14 33 32 17l18 16" fill="none" stroke="#C9A227" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 31v16h24V31" fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
      <path d="M29 47v-8h6v8" fill="#fff" />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className={`font-display text-xl font-semibold tracking-tight ${light ? 'text-white' : 'text-navy'}`}>
        Triangle Homes
      </span>
    </span>
  );
}
