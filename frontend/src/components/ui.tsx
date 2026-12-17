import type { CSSProperties, ReactNode } from 'react';
import { useCountUp, useInView } from '../hooks';

export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="ParkPulse logo">
      <defs>
        <linearGradient id="pp-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0d9478" />
          <stop offset="100%" stopColor="#0a7c66" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#pp-logo)" />
      <path d="M13 10v44M51 10v44" stroke="rgba(255,255,255,.55)" strokeWidth="3" strokeDasharray="7 6" strokeLinecap="round" />
      <text x="32" y="45" fontFamily="Inter, -apple-system, sans-serif" fontSize="32" fontWeight="800" fill="#ffffff" textAnchor="middle">
        P
      </text>
    </svg>
  );
}

/** Scroll-reveal wrapper: fade + rise, staggered via `delay` (ms). */
export function Reveal({
  children,
  delay = 0,
  className = '',
  style,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const { ref, inView } = useInView<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={`reveal${inView ? ' is-visible' : ''}${className ? ` ${className}` : ''}`}
      style={{ transitionDelay: `${delay}ms`, ...style }}
    >
      {children}
    </div>
  );
}

/** Animated number that counts up when scrolled into view. */
export function CountUp({
  value,
  suffix = '',
  format,
}: {
  value: number;
  suffix?: string;
  format?: (n: number) => string;
}) {
  const { ref, inView } = useInView<HTMLSpanElement>(0.4);
  const current = useCountUp(value, inView);
  return (
    <span ref={ref}>
      {format ? format(current) : current.toLocaleString('en-IN')}
      {suffix}
    </span>
  );
}

export function Stars({ rating }: { rating: number }) {
  const full = Math.round(rating);
  return (
    <span className="stars" role="img" aria-label={`Rated ${rating} out of 5`}>
      {'★'.repeat(full)}
      <span style={{ opacity: 0.25 }}>{'★'.repeat(Math.max(0, 5 - full))}</span>
    </span>
  );
}

export function CarIcon({ color = '#d95f4b' }: { color?: string }) {
  return (
    <svg width="34" height="22" viewBox="0 0 34 22" aria-hidden="true">
      <path d="M4 16 L7 8 Q8 5.5 11 5 L23 5 Q26 5.5 27 8 L30 16" fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      <rect x="2.5" y="14.5" width="29" height="4.5" rx="2" fill={color} opacity="0.9" />
      <circle cx="9" cy="19.5" r="2.4" fill="none" stroke={color} strokeWidth="1.6" />
      <circle cx="25" cy="19.5" r="2.4" fill="none" stroke={color} strokeWidth="1.6" />
      <rect x="12" y="7.5" width="10" height="5" rx="1" fill={color} opacity="0.3" />
    </svg>
  );
}

export function BikeIcon({ color = '#0a7c66' }: { color?: string }) {
  return (
    <svg width="32" height="22" viewBox="0 0 32 22" aria-hidden="true" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round">
      <circle cx="7" cy="16" r="4.5" />
      <circle cx="25" cy="16" r="4.5" />
      <path d="M7 16 L13 8 L19 8 L25 16 M13 8 L11 5 M19 8 L21 5 L24 5" />
    </svg>
  );
}

export function BoltIcon({ color = '#d97706' }: { color?: string }) {
  return (
    <svg width="18" height="24" viewBox="0 0 18 24" aria-hidden="true">
      <path d="M11 1 L3 14 H8.5 L7 23 L15 9.5 H9.5 Z" fill={color} />
    </svg>
  );
}

export function PinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" style={{ flex: 'none', marginTop: 3, color: 'var(--accent)' }}>
      <path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ color: 'var(--slate)' }}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.8-3.8" />
    </svg>
  );
}
