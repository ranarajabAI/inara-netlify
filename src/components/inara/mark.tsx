import { useId } from "react";

export function InaraMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const gradient = `inara-g-${id}`;
  const mask = `inara-m-${id}`;
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="var(--gold-bright)" />
          <stop offset="52%" stopColor="var(--gold)" />
          <stop offset="100%" stopColor="var(--gold-deep)" />
        </linearGradient>
        <mask id={mask}>
          <circle cx="29" cy="34" r="20" fill="white" />
          <circle cx="40" cy="31" r="16" fill="black" />
        </mask>
      </defs>
      <circle cx="29" cy="34" r="20" fill={`url(#${gradient})`} mask={`url(#${mask})`} />
      <path
        fill={`url(#${gradient})`}
        d="M46 15.2l1.45 4 4.2 1.05-4.2 1.25L46 25.6l-1.45-4.1-4.2-1.25 4.2-1.05z"
      />
      <path
        fill={`url(#${gradient})`}
        opacity="0.8"
        d="M16 18.2l.7 1.8 1.9.45-1.9.55L16 22.9l-.7-1.9-1.9-.55 1.9-.45z"
      />
    </svg>
  );
}

export function NightWaves() {
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 bottom-0 h-40 w-full text-gold opacity-40 sm:h-52"
      viewBox="0 0 1200 220"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        d="M0 140C180 60 320 200 520 120S860 40 1200 130"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.65"
        d="M0 170C200 100 380 210 620 150S980 80 1200 168"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="0.8"
        opacity="0.45"
        d="M0 100C240 40 420 150 680 90S1000 30 1200 96"
      />
    </svg>
  );
}

export function Ornament() {
  return (
    <div className="flex w-full items-center gap-3" aria-hidden="true">
      <span className="rule" />
      <span className="size-1.5 rotate-45 bg-gold" />
      <span className="rule" />
    </div>
  );
}
