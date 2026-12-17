import { useMemo, useRef, useState } from 'react';
import { useApp } from '../context';
import { AREAS } from '../data';
import type { Lot } from '../types';
import { formatINR } from '../utils';
import { ClockIcon, PinIcon, Stars } from '../components/ui';

function HeroArt() {
  const buildings = [
    { x: 18, w: 52, h: 150 }, { x: 78, w: 40, h: 205 }, { x: 126, w: 60, h: 128 },
    { x: 330, w: 46, h: 188 }, { x: 384, w: 58, h: 142 }, { x: 450, w: 42, h: 218 },
  ];
  const windows: { x: number; y: number; delay: string; amber: boolean }[] = [];
  buildings.forEach((b, bi) => {
    for (let col = 0; col < Math.floor(b.w / 14); col += 1) {
      for (let row = 0; row < Math.floor(b.h / 22); row += 1) {
        if ((col * 7 + row * 3 + bi) % 3 !== 0) {
          windows.push({
            x: b.x + 7 + col * 14,
            y: 300 - b.h + 12 + row * 22,
            delay: `${((col + row + bi) % 5) * 0.7}s`,
            amber: (col + row) % 4 === 0,
          });
        }
      }
    }
  });
  return (
    <div className="hero-art" aria-hidden="true">
      <span className="art-tag">Bengaluru · Live grid</span>
      <svg viewBox="0 0 510 360" width="100%" role="img" aria-label="Illustration of a Bengaluru parking structure at night">
        <defs>
          <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#b6f09c" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#b6f09c" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="442" cy="52" r="46" fill="url(#moonGlow)" />
        <circle cx="442" cy="52" r="17" fill="#e8f7d8" />
        <circle cx="436" cy="47" r="3.5" fill="#cfe6bd" />
        <circle cx="449" cy="58" r="2.5" fill="#cfe6bd" />
        {buildings.map((b, i) => (
          <rect key={i} x={b.x} y={300 - b.h} width={b.w} height={b.h} rx="3" fill="#101a14" stroke="rgba(182,240,156,.18)" />
        ))}
        {windows.map((w, i) => (
          <rect key={i} className="window-glow" style={{ animationDelay: w.delay }} x={w.x} y={w.y} width="7" height="9" rx="1" fill={w.amber ? '#f5b544' : '#b6f09c'} opacity="0.8" />
        ))}
        {/* parking structure */}
        <g>
          <rect x="196" y="168" width="128" height="132" rx="6" fill="#132019" stroke="rgba(182,240,156,.4)" strokeWidth="1.5" />
          {[196, 228, 260].map((y) => (
            <line key={y} x1="196" y1={y} x2="324" y2={y} stroke="rgba(182,240,156,.3)" strokeDasharray="5 5" />
          ))}
          {[0, 1, 2, 3].map((col) =>
            [0, 1, 2].map((row) => {
              const highlighted = col === 2 && row === 1;
              return (
                <g key={`${col}-${row}`}>
                  <rect
                    className={highlighted ? 'bay-glow' : undefined}
                    x={206 + col * 30}
                    y={176 + row * 32}
                    width="24"
                    height="24"
                    rx="3"
                    fill={highlighted ? 'rgba(182,240,156,.35)' : 'rgba(238,247,234,.05)'}
                    stroke={highlighted ? '#b6f09c' : 'rgba(238,247,234,.22)'}
                    strokeWidth={highlighted ? 2 : 1}
                  />
                  {highlighted && (
                    <text x={206 + col * 30 + 12} y={176 + row * 32 + 17} textAnchor="middle" fontFamily="'Space Grotesk',sans-serif" fontWeight="700" fontSize="14" fill="#b6f09c">P</text>
                  )}
                </g>
              );
            }),
          )}
          <rect x="246" y="146" width="28" height="20" rx="4" fill="#b6f09c" />
          <text x="260" y="161" textAnchor="middle" fontFamily="'Space Grotesk',sans-serif" fontWeight="700" fontSize="14" fill="#0a0f0d">P</text>
        </g>
        {/* road + route */}
        <rect x="0" y="300" width="510" height="60" fill="#0c130f" />
        <line x1="0" y1="330" x2="510" y2="330" stroke="#f5b544" strokeWidth="3" strokeDasharray="26 18" opacity="0.75" />
        <path className="route-line" d="M28 330 C 120 330, 150 268, 218 240 S 268 222, 278 220" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="28" cy="330" r="6" fill="#0a0f0d" stroke="#34d399" strokeWidth="2.5" />
        {/* little car */}
        <g transform="translate(52 306)">
          <path d="M4 14 L9 5 Q10 3 14 3 L30 3 Q34 3 36 6 L40 14" fill="none" stroke="#eef7ea" strokeWidth="2.2" strokeLinejoin="round" />
          <rect x="1" y="12.5" width="43" height="6" rx="3" fill="#b6f09c" />
          <circle cx="11" cy="19" r="3.4" fill="#0a0f0d" stroke="#eef7ea" strokeWidth="1.8" />
          <circle cx="34" cy="19" r="3.4" fill="#0a0f0d" stroke="#eef7ea" strokeWidth="1.8" />
        </g>
      </svg>
    </div>
  );
}

export default function Home({ lots, isLive }: { lots: Lot[]; isLive: boolean }) {
  const { navigate, serverOnline } = useApp();
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('All');
  const lotsRef = useRef<HTMLElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lots.filter((lot) => {
      const areaOk = area === 'All' || lot.area === area;
      const searchOk = !q || `${lot.name} ${lot.area} ${lot.address}`.toLowerCase().includes(q);
      return areaOk && searchOk;
    });
  }, [lots, search, area]);

  const totalFree = lots.reduce((sum, l) => sum + l.availableSlots, 0);
  const areasCovered = new Set(lots.map((l) => l.area)).size;

  const scrollToLots = () => lotsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="view-enter">
      <section className="hero wrap">
        <div className="hero-grid">
          <div>
            <span className="eyebrow"><span className="live-dot" /> Bengaluru · {isLive ? 'Live availability' : 'Preview data'}</span>
            <h1>Park <span className="accent">before</span> you arrive.</h1>
            <p className="lede">
              No more circling Koramangala for twenty minutes. See <strong>live parking bays</strong> across
              Bengaluru, hold yours for 5 minutes, and roll straight in with a QR pass.
            </p>
            <form
              className="searchbar"
              onSubmit={(e) => { e.preventDefault(); scrollToLots(); }}
              role="search"
            >
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search area, landmark or parking deck…"
                aria-label="Search parking by area, landmark or name"
              />
              <button type="submit" className="btn btn-primary">Find my bay →</button>
            </form>
            <div className="stat-chips">
              <div className="stat-chip"><b>{totalFree}</b><span>slots free {serverOnline && isLive ? 'right now' : 'in preview'}</span></div>
              <div className="stat-chip"><b>{areasCovered}</b><span>areas covered</span></div>
              <div className="stat-chip"><b>5 min</b><span>free slot hold</span></div>
            </div>
          </div>
          <HeroArt />
        </div>
      </section>

      <section className="section wrap" ref={lotsRef} id="explore">
        <div className="section-head">
          <div>
            <p className="kicker">Explore parking</p>
            <h2>Decks with a bay waiting for you</h2>
            <p>{isLive ? 'Availability updates live from the Java backend.' : 'Showing preview decks while the server wakes — live numbers replace these automatically.'}</p>
          </div>
        </div>
        <div className="chips" role="group" aria-label="Filter by area">
          {AREAS.map((a) => (
            <button key={a} type="button" className={`chip${area === a ? ' active' : ''}`} onClick={() => setArea(a)} aria-pressed={area === a}>
              {a}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>No bays match that search</h3>
            <p>Try another area — new decks are added as ParkPulse grows across the city.</p>
            <p style={{ marginTop: '1.2rem' }}>
              <button type="button" className="btn btn-ghost" onClick={() => { setSearch(''); setArea('All'); }}>Clear filters</button>
            </p>
          </div>
        ) : (
          <div className="lot-grid">
            {filtered.map((lot, idx) => {
              const pct = lot.totalSlots > 0 ? Math.round((lot.availableSlots / lot.totalSlots) * 100) : 0;
              const low = pct <= 25;
              return (
                <article className="lot-card" key={lot.id} style={{ animationDelay: `${idx * 70}ms` }}>
                  <div className="lot-top">
                    <div>
                      <p className="lot-area">{lot.area}</p>
                      <h3>{lot.name}</h3>
                      <p className="lot-addr"><PinIcon />{lot.address}</p>
                    </div>
                    <div className="price-tag">
                      <b>{formatINR(lot.pricePerHour)}</b>
                      <span>per hour</span>
                    </div>
                  </div>
                  <div className="lot-meta">
                    <span><Stars rating={lot.rating} /> <b className="mono">{lot.rating.toFixed(1)}</b></span>
                    <span style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}><ClockIcon />{lot.openHours}</span>
                  </div>
                  <div className="tags">
                    {lot.amenities.map((a) => <span className="tag" key={a}>{a}</span>)}
                  </div>
                  <div className="avail-row">
                    <span className={low ? 'low' : undefined}>{low ? 'Filling fast' : 'Good availability'}</span>
                    <b className={low ? 'low' : undefined}>{lot.availableSlots} of {lot.totalSlots} slots free</b>
                  </div>
                  <div className="avail-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% of slots available at ${lot.name}`}>
                    <div className={`avail-fill${low ? ' low' : ''}`} style={{ width: `${pct}%` }} />
                  </div>
                  <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={() => navigate({ name: 'lot', id: lot.id })}>
                    View live slot map
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="section wrap">
        <div className="section-head">
          <div>
            <p className="kicker">How it works</p>
            <h2>Three steps. Zero circling.</h2>
          </div>
        </div>
        <div className="steps">
          <div className="step">
            <p className="step-num">01</p>
            <h3>Pick your bay on the live map</h3>
            <p>Every deck shows a real-time floor plan. Green bays are free — tap one and Redis locks it for you for 5 minutes while you decide.</p>
          </div>
          <div className="step">
            <p className="step-num">02</p>
            <h3>Confirm &amp; get your QR pass</h3>
            <p>Add your vehicle number, choose your hours, and your booking is confirmed instantly with a QR pass stored in My Bookings.</p>
          </div>
          <div className="step">
            <p className="step-num">03</p>
            <h3>Roll in, scan, park</h3>
            <p>Show the QR at entry. Check-in and check-out events stream through Kafka, and overstays are billed fairly by the hour.</p>
          </div>
        </div>
      </section>

      <div className="wrap">
        <div className="tech-strip" aria-label="Technology stack">
          <span><b>Java 17</b></span><span>Spring Boot</span><span>PostgreSQL</span>
          <span>Redis holds</span><span>Kafka events</span><span>JWT auth</span><span>React + TypeScript</span>
        </div>
      </div>
    </div>
  );
}
