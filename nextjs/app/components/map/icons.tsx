/* Shared map icons: regular geometry and one stroke weight across controls,
   restaurant details and Must Eat details. Existing exports stay shared. */
export function SearchGlassIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.75" />
      <path d="m15.5 15.5 5 5" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

const HEART_PATH =
  'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z';

export function HeartIcon({ filled, outlined }: { filled: boolean; outlined?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" aria-hidden="true">
      {outlined && <path d={HEART_PATH} stroke="var(--et-ink)" strokeWidth="3.5" fill="none" />}
      <path d={HEART_PATH} />
    </svg>
  );
}

const visitIcons = {
  phone: <path d="M7.5 3H5a2 2 0 0 0-2 2c0 8.5 7.5 16 16 16a2 2 0 0 0 2-2v-2.5a1 1 0 0 0-.7-1l-4.1-1.3a1 1 0 0 0-1 .25l-1.8 1.8a15 15 0 0 1-5.65-5.65l1.8-1.8a1 1 0 0 0 .25-1L8.5 3.7a1 1 0 0 0-1-.7Z" />,
  web: (
    <>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18" />
    </>
  ),
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  share: (
    <>
      <circle cx="5" cy="12" r="2.75" />
      <circle cx="18" cy="5" r="2.75" />
      <circle cx="18" cy="19" r="2.75" />
      <path d="m7.4 10.7 8.2-4.4m-8.2 7 8.2 4.4" />
    </>
  ),
};

export function VisitIcon({ name }: { name: keyof typeof visitIcons }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {visitIcons[name]}
    </svg>
  );
}
