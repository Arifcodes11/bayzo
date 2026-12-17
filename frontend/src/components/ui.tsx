import { Component, useEffect, useId, useRef } from 'react';
import type { CSSProperties, ErrorInfo, ReactNode } from 'react';
import { useCountUp, useInView } from '../hooks';

/* ------------------------------------------------------------------ */
/* Bayzo logo: rounded Bay Yellow tile + black location pin.           */
/* ------------------------------------------------------------------ */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Bayzo logo" style={{ flex: 'none', display: 'block' }}>
      <rect width="64" height="64" rx="15" fill="#FFC700" />
      <path d="M32 53s-15.5-12.4-15.5-24.2A15.5 15.5 0 1 1 47.5 28.8C47.5 40.6 32 53 32 53z" fill="#111111" />
      <circle cx="32" cy="28.5" r="6.2" fill="#FFC700" />
    </svg>
  );
}

export function LogoWord() {
  return <span className="logo-word">Bayzo</span>;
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
  return (
    <span className="stars" role="img" aria-label={`Rated ${rating} out of 5`}>
      ★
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

export function BikeIcon({ color = '#128a43' }: { color?: string }) {
  return (
    <svg width="32" height="22" viewBox="0 0 32 22" aria-hidden="true" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round">
      <circle cx="7" cy="16" r="4.5" />
      <circle cx="25" cy="16" r="4.5" />
      <path d="M7 16 L13 8 L19 8 L25 16 M13 8 L11 5 M19 8 L21 5 L24 5" />
    </svg>
  );
}

export function BoltIcon({ color = '#ffc700' }: { color?: string }) {
  return (
    <svg width="18" height="24" viewBox="0 0 18 24" aria-hidden="true">
      <path d="M11 1 L3 14 H8.5 L7 23 L15 9.5 H9.5 Z" fill={color} stroke="#111111" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

export function PinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', marginTop: 3 }}>
      <path d="M12 21.5s-7.2-5.8-7.2-11.3a7.2 7.2 0 1 1 14.4 0C19.2 15.7 12 21.5 12 21.5z" fill="#111111" />
      <circle cx="12" cy="10.2" r="2.9" fill="#FFC700" />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ color: 'var(--muted)', flex: 'none' }}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.8-3.8" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Error boundary for the lazily-loaded 3D chunks: a chunk failure     */
/* must never blank the page — render the branded fallback instead.    */
/* ------------------------------------------------------------------ */
interface ErrorBoundaryProps {
  fallback: ReactNode;
  onError?: () => void;
  children: ReactNode;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

/** Branded loading panel shown while a 3D chunk loads. */
export function ThreeLoading({ label = 'Loading 3D live map…' }: { label?: string }) {
  return (
    <div className="three-loading" role="status" aria-label={label}>
      <span className="three-pin" aria-hidden="true">
        <LogoMark size={44} />
      </span>
      <span className="three-spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Illustrated area / deck scene, in the Bayzo palette: asphalt        */
/* buildings, concrete sky, Bay Yellow signs + cars, Free Bay green    */
/* trees. Seeded per area so every tile looks like its own place.      */
/* ------------------------------------------------------------------ */
const SKIES = ['#f4f3ee', '#f1ecdc', '#e9efe2', '#f6f0dc', '#eceade', '#eef0e6'];
const GREENS = ['#2fd16b', '#25b558', '#3ecf74', '#1f9d4d'];

function hashSeed(text: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function AreaArt({ area, seed = 0 }: { area: string; seed?: number }) {
  const rand = rng(hashSeed(area, seed));
  const sky = SKIES[Math.floor(rand() * SKIES.length)];
  const green = GREENS[Math.floor(rand() * GREENS.length)];
  const sunX = 318 + Math.floor(rand() * 44);
  const sunY = 34 + Math.floor(rand() * 22);

  // Background towers (asphalt family, varied heights).
  const towers = [8, 52, 296, 338].map((x) => {
    const h = 78 + Math.floor(rand() * 62);
    const w = 34 + Math.floor(rand() * 18);
    const shade = ['#23231f', '#2e2e28', '#1a1a17', '#38382f'][Math.floor(rand() * 4)];
    return { x, y: 214 - h, w, h, shade };
  });
  const windows = towers.flatMap((t, ti) => {
    const cells: { x: number; y: number; lit: boolean; key: string }[] = [];
    for (let r = 0; r < Math.floor(t.h / 18); r += 1) {
      for (let c = 0; c < Math.floor(t.w / 13); c += 1) {
        if (rand() > 0.45) {
          cells.push({ x: t.x + 6 + c * 13, y: t.y + 8 + r * 18, lit: rand() > 0.55, key: `${ti}-${r}-${c}` });
        }
      }
    }
    return cells;
  });

  // Deck bays: free (white/green), held (yellow), booked (warm grey), yours (black).
  const bayFills = ['#ffffff', '#ffc700', '#b9b7ae', '#ffffff', '#e7f8ec', '#b9b7ae'];
  const bays = [0, 1, 2, 3].flatMap((col) =>
    [0, 1, 2].map((row) => ({
      col,
      row,
      fill: col === 2 && row === 1 ? '#111111' : bayFills[Math.floor(rand() * bayFills.length)],
      yours: col === 2 && row === 1,
    })),
  );

  const trees = [28, 356, 84, 312].map((x, i) => ({
    x: x + Math.floor(rand() * 14) - 7,
    r: 13 + Math.floor(rand() * 8),
    y: 188 + Math.floor(rand() * 10),
    shade: i % 2 === 0 ? green : '#1f9d4d',
  }));
  const carColors = ['#ffc700', '#111111', '#2fd16b', '#ffffff'];
  const car1 = carColors[Math.floor(rand() * carColors.length)];
  const car2 = carColors[Math.floor(rand() * carColors.length)];

  // viewBox carries 20 units of sky headroom and the roof sign sits
  // lower on the deck, so `slice` cropping in wide tiles (which eats
  // ~34 units off the top at desktop width) never clips the P sign.
  return (
    <svg viewBox="0 -20 400 270" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect y="-20" width="400" height="270" fill={sky} />
      <circle cx={sunX} cy={sunY} r="23" fill="#ffc700" />
      <circle cx={sunX} cy={sunY} r="32" fill="#ffc700" opacity="0.22" />
      <g fill="#ffffff" opacity="0.85">
        <ellipse cx="66" cy="42" rx="34" ry="13" />
        <ellipse cx="92" cy="34" rx="22" ry="11" />
        <ellipse cx="252" cy="30" rx="26" ry="10" opacity="0.7" />
      </g>

      {/* background towers */}
      {towers.map((t, i) => (
        <rect key={i} x={t.x} y={t.y} width={t.w} height={t.h} rx="4" fill={t.shade} />
      ))}
      {windows.map((w) => (
        <rect key={w.key} x={w.x} y={w.y} width="7" height="9" rx="1.5" fill={w.lit ? '#ffc700' : '#f4f3ee'} opacity={w.lit ? 0.95 : 0.55} />
      ))}

      {/* area landmark touches */}
      {area === 'MG Road' && (
        <g>
          <rect x="0" y="118" width="400" height="7" fill="#111111" />
          {[36, 132, 268, 364].map((x) => (
            <rect key={x} x={x} y="125" width="9" height="89" fill="#2e2e28" />
          ))}
          <g>
            <rect x="150" y="92" width="104" height="26" rx="9" fill="#2fd16b" />
            <rect x="158" y="99" width="88" height="9" rx="4" fill="#111111" opacity="0.75" />
            <rect x="150" y="112" width="104" height="6" fill="#ffc700" />
          </g>
        </g>
      )}
      {area === 'Electronic City' && (
        <g>
          <path d="M0 150 Q200 116 400 150 L400 160 Q200 126 0 160 Z" fill="#2e2e28" />
          {[60, 200, 340].map((x) => (
            <rect key={x} x={x} y="148" width="10" height="66" fill="#111111" />
          ))}
        </g>
      )}
      {area === 'Koramangala' && (
        <g>
          <path d="M14 196 l30-14 30 14 z" fill="#ffc700" />
          <rect x="20" y="196" width="48" height="18" fill="#111111" />
          <rect x="27" y="201" width="34" height="8" rx="2" fill="#f4f3ee" opacity="0.85" />
        </g>
      )}

      {/* the Bayzo parking deck */}
      <g>
        <rect x="112" y="62" width="176" height="152" rx="12" fill="#ffffff" stroke="#111111" strokeWidth="3" />
        {[112, 163].map((y) => (
          <line key={y} x1="112" y1={y} x2="288" y2={y} stroke="#e3e1d6" strokeWidth="3" />
        ))}
        {bays.map(({ col, row, fill, yours }) => (
          <rect
            key={`${col}-${row}`}
            x={126 + col * 42}
            y={76 + row * 51}
            width="34"
            height="29"
            rx="6"
            fill={fill}
            stroke={fill === '#ffffff' || fill === '#e7f8ec' ? '#2fd16b' : '#111111'}
            strokeWidth={fill === '#ffffff' || fill === '#e7f8ec' ? 2.4 : 1.4}
            opacity={yours ? 1 : 0.96}
          />
        ))}
        <text x="227" y="148" textAnchor="middle" fontFamily="'Space Grotesk', sans-serif" fontWeight="700" fontSize="17" fill="#ffc700">P</text>
        {/* roof sign, seated on the deck's top edge (clear of slice crop) */}
        <rect x="178" y="38" width="44" height="36" rx="10" fill="#ffc700" stroke="#111111" strokeWidth="3" />
        <text x="200" y="64" textAnchor="middle" fontFamily="'Space Grotesk', sans-serif" fontWeight="700" fontSize="22" fill="#111111">P</text>
      </g>

      {/* trees */}
      {trees.map((t, i) => (
        <g key={i}>
          <rect x={t.x - 2.5} y={t.y + t.r - 4} width="5" height="18" rx="2" fill="#3a352a" />
          <circle cx={t.x} cy={t.y} r={t.r} fill={t.shade} />
          <circle cx={t.x - t.r * 0.55} cy={t.y + 5} r={t.r * 0.62} fill={t.shade} opacity="0.75" />
        </g>
      ))}

      {/* asphalt road with yellow dashes */}
      <rect x="0" y="214" width="400" height="36" fill="#111111" />
      <line x1="0" y1="232" x2="400" y2="232" stroke="#ffc700" strokeWidth="4" strokeDasharray="28 22" />
      {/* cars */}
      <g transform="translate(38 192)">
        <path d="M7 17 L14 6 Q15 3 20 3 L38 3 Q43 3 45 7 L50 17" fill={car1} stroke="#111111" strokeWidth="2.2" strokeLinejoin="round" />
        <rect x="18" y="6" width="20" height="7" rx="2" fill="#111111" opacity="0.8" />
        <rect x="2" y="15.5" width="54" height="9" rx="4.5" fill={car1} stroke="#111111" strokeWidth="2.2" />
        <circle cx="14" cy="25" r="4.6" fill="#111111" />
        <circle cx="14" cy="25" r="2" fill="#f4f3ee" />
        <circle cx="44" cy="25" r="4.6" fill="#111111" />
        <circle cx="44" cy="25" r="2" fill="#f4f3ee" />
      </g>
      <g transform="translate(312 198) scale(0.82)">
        <path d="M7 17 L14 6 Q15 3 20 3 L38 3 Q43 3 45 7 L50 17" fill={car2} stroke="#111111" strokeWidth="2.4" strokeLinejoin="round" />
        <rect x="18" y="6" width="20" height="7" rx="2" fill="#111111" opacity="0.8" />
        <rect x="2" y="15.5" width="54" height="9" rx="4.5" fill={car2} stroke="#111111" strokeWidth="2.4" />
        <circle cx="14" cy="25" r="4.6" fill="#111111" />
        <circle cx="44" cy="25" r="4.6" fill="#111111" />
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Branded confirmation dialog (replaces the native confirm prompt,  */
/* not surface reliably in embedded/automated browsers). Black card,  */
/* Bay Yellow accent, blurred backdrop. Escape + backdrop dismiss,    */
/* focus starts on the safe (cancel) action for destructive prompts,  */
/* Tab is trapped inside, and focus returns to the opener on close.   */
/* Reusable for any destructive action (booking cancel, admin, ...).  */
/* ------------------------------------------------------------------ */
export interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive prompts autofocus Cancel; benign ones autofocus Confirm. */
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  // Keep the latest callbacks without re-running the focus effect.
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (danger ? cancelRef.current : confirmRef.current)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!busyRef.current) onCancelRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled)'),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus();
    };
    // Mount-only: focus management must not re-run on re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
      >
        <span className="modal-mark" aria-hidden="true">
          <LogoMark size={40} />
        </span>
        <h2 id={titleId} className="modal-title">{title}</h2>
        <p id={messageId} className="modal-message">{message}</p>
        <div className="modal-actions">
          <button
            ref={cancelRef}
            type="button"
            className="btn btn-outline-dark modal-btn"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`btn modal-btn ${danger ? 'btn-danger' : 'btn-yellow'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
