export function LogoMark({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="ParkPulse logo">
      <rect width="64" height="64" rx="14" fill="#111a16" stroke="rgba(182,240,156,.35)" />
      <path d="M14 8v48M50 8v48" stroke="#b6f09c" strokeWidth="3" strokeDasharray="7 6" strokeLinecap="round" />
      <text x="32" y="45" fontFamily="'Space Grotesk', sans-serif" fontSize="32" fontWeight="700" fill="#eef7ea" textAnchor="middle">
        P
      </text>
    </svg>
  );
}

export function Stars({ rating }: { rating: number }) {
  const full = Math.round(rating);
  return (
    <span className="stars" role="img" aria-label={`Rated ${rating} out of 5`}>
      {'★'.repeat(full)}
      <span style={{ opacity: 0.3 }}>{'★'.repeat(Math.max(0, 5 - full))}</span>
    </span>
  );
}

export function CarIcon({ color = '#ff7a66' }: { color?: string }) {
  return (
    <svg width="34" height="22" viewBox="0 0 34 22" aria-hidden="true">
      <path d="M4 16 L7 8 Q8 5.5 11 5 L23 5 Q26 5.5 27 8 L30 16" fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      <rect x="2.5" y="14.5" width="29" height="4.5" rx="2" fill={color} opacity="0.85" />
      <circle cx="9" cy="19.5" r="2.4" fill="#0a0f0d" stroke={color} strokeWidth="1.6" />
      <circle cx="25" cy="19.5" r="2.4" fill="#0a0f0d" stroke={color} strokeWidth="1.6" />
      <rect x="12" y="7.5" width="10" height="5" rx="1" fill={color} opacity="0.35" />
    </svg>
  );
}

export function BikeIcon({ color = '#a7bcae' }: { color?: string }) {
  return (
    <svg width="32" height="22" viewBox="0 0 32 22" aria-hidden="true" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round">
      <circle cx="7" cy="16" r="4.5" />
      <circle cx="25" cy="16" r="4.5" />
      <path d="M7 16 L13 8 L19 8 L25 16 M13 8 L11 5 M19 8 L21 5 L24 5" />
    </svg>
  );
}

export function BoltIcon({ color = '#f5b544' }: { color?: string }) {
  return (
    <svg width="18" height="24" viewBox="0 0 18 24" aria-hidden="true">
      <path d="M11 1 L3 14 H8.5 L7 23 L15 9.5 H9.5 Z" fill={color} />
    </svg>
  );
}

export function PinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#34d399" strokeWidth="2" style={{ flex: 'none', marginTop: 3 }}>
      <path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.6" fill="#34d399" stroke="none" />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#8fa89b" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}
