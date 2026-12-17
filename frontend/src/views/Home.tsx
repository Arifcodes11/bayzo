import { useMemo, useRef, useState } from 'react';
import { useApp } from '../context';
import { AREAS } from '../data';
import type { Lot } from '../types';
import { formatINR } from '../utils';
import { ClockIcon, CountUp, PinIcon, Reveal, SearchIcon, Stars } from '../components/ui';

/** Soft tint + accent per area for the illustrated card headers. */
const AREA_ART: Record<string, { sky: string; deep: string; mid: string; sun: string }> = {
  Koramangala: { sky: '#e3f2ec', deep: '#0a7c66', mid: '#57b79e', sun: '#f5c86b' },
  Indiranagar: { sky: '#fdeee4', deep: '#c2603e', mid: '#e89a76', sun: '#f7d08a' },
  'MG Road': { sky: '#e6eefb', deep: '#3e6fb0', mid: '#7ba3d4', sun: '#f5c86b' },
  Whitefield: { sky: '#efe9fb', deep: '#6b5ca5', mid: '#a394d4', sun: '#f2c9e0' },
  'HSR Layout': { sky: '#e8f5e3', deep: '#4c8a3f', mid: '#8cc47e', sun: '#f7d08a' },
  'Electronic City': { sky: '#e2f4f7', deep: '#1f7a8c', mid: '#63b3c4', sun: '#f5c86b' },
};
const FALLBACK_ART = AREA_ART.Koramangala;

/** Geometric parking-deck illustration, tinted per area. Pure SVG. */
function LotArt({ lot }: { lot: Lot }) {
  const art = AREA_ART[lot.area] ?? FALLBACK_ART;
  const seed = lot.id;
  const bays = [0, 1, 2, 3].map((col) =>
    [0, 1, 2].map((row) => {
      const state = (col * 3 + row * 5 + seed) % 4;
      return { col, row, state, yours: col === 2 && row === 1 };
    }),
  ).flat();
  return (
    <svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="400" height="250" fill={art.sky} />
      <circle cx="338" cy="46" r="24" fill={art.sun} opacity="0.9" />
      <circle cx="70" cy="52" r="30" fill="#ffffff" opacity="0.55" />
      <circle cx="104" cy="44" r="20" fill="#ffffff" opacity="0.45" />
      {/* background towers */}
      <rect x="18" y="96" width="44" height="118" rx="5" fill={art.mid} opacity="0.45" />
      <rect x="330" y="82" width="50" height="132" rx="5" fill={art.mid} opacity="0.4" />
      <rect x="292" y="118" width="32" height="96" rx="5" fill={art.mid} opacity="0.55" />
      {/* parking deck */}
      <rect x="108" y="58" width="184" height="156" rx="12" fill="#ffffff" />
      <rect x="108" y="58" width="184" height="156" rx="12" fill="none" stroke="rgba(0,0,0,0.06)" />
      {[110, 162].map((y) => (
        <line key={y} x1="108" y1={y} x2="292" y2={y} stroke="rgba(0,0,0,0.08)" strokeWidth="2" />
      ))}
      {bays.map(({ col, row, state, yours }) => (
        <rect
          key={`${col}-${row}`}
          x={122 + col * 42}
          y={72 + row * 52}
          width="34"
          height="30"
          rx="7"
          fill={yours ? art.deep : state === 0 ? '#fdeeea' : state === 1 ? '#ececf0' : '#eef6f2'}
          stroke={yours ? art.deep : 'rgba(0,0,0,0.07)'}
          strokeWidth="1.5"
        />
      ))}
      <text x="217" y="140" textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight="800" fontSize="17" fill="#ffffff">P</text>
      {/* deck sign */}
      <rect x="182" y="30" width="36" height="28" rx="8" fill={art.deep} />
      <text x="200" y="50" textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight="800" fontSize="17" fill="#ffffff">P</text>
      {/* road */}
      <rect x="0" y="214" width="400" height="36" fill="#e9e9ee" />
      <line x1="0" y1="232" x2="400" y2="232" stroke="#ffffff" strokeWidth="4" strokeDasharray="30 22" />
      {/* little car */}
      <g transform="translate(46 196)">
        <path d="M6 16 L12 6 Q13 3 18 3 L36 3 Q41 3 43 7 L47 16" fill="none" stroke={art.deep} strokeWidth="2.6" strokeLinejoin="round" />
        <rect x="2" y="14.5" width="50" height="8" rx="4" fill={art.deep} />
        <circle cx="13" cy="23" r="4.2" fill="#ffffff" stroke={art.deep} strokeWidth="2.2" />
        <circle cx="41" cy="23" r="4.2" fill="#ffffff" stroke={art.deep} strokeWidth="2.2" />
      </g>
      {/* trees */}
      <g>
        <rect x="316" y="192" width="5" height="22" rx="2" fill="#a9744f" />
        <circle cx="318" cy="182" r="17" fill={art.mid} />
        <rect x="76" y="198" width="5" height="18" rx="2" fill="#a9744f" />
        <circle cx="78" cy="190" r="13" fill={art.mid} opacity="0.85" />
      </g>
    </svg>
  );
}

/** Floating phone/app card with mini live slot map + QR pass. */
function HeroVisual({ totalFree, isLive }: { totalFree: number; isLive: boolean }) {
  const bays: { code: string; cls: string }[] = [
    { code: 'G-01', cls: '' }, { code: 'G-02', cls: 'occupied' },
    { code: 'G-03', cls: '' }, { code: 'G-04', cls: 'booked' },
    { code: 'G-05', cls: 'held' }, { code: 'G-06', cls: 'yours' },
    { code: 'G-07', cls: '' }, { code: 'G-08', cls: 'occupied' },
    { code: 'G-09', cls: '' }, { code: 'G-10', cls: '' },
    { code: 'G-11', cls: 'booked' }, { code: 'G-12', cls: '' },
  ];
  return (
    <div className="hero-visual" aria-hidden="true">
      <div className="float-chip chip-held">
        <span className="chip-dot" style={{ background: '#f5a623' }} />
        Slot held <small>· 04:59 left</small>
      </div>
      <div className="float-chip chip-qr">
        <span className="chip-dot" style={{ background: '#0a7c66' }} />
        QR pass ready <small>· PP-7K2QX</small>
      </div>
      <div className="float-chip chip-free">
        <span className="chip-dot" style={{ background: '#0d9478' }} />
        {totalFree} slots free <small>· Bengaluru</small>
      </div>
      <div className="phone-card">
        <div className="phone-notch" />
        <div className="phone-head">
          <div>
            <h3>MG Road Metro Park</h3>
            <p>Ground floor · live slot map</p>
          </div>
          <span className="phone-live"><span className="live-dot" />{isLive ? 'LIVE' : 'PREVIEW'}</span>
        </div>
        <div className="mini-map">
          {bays.map((b) => (
            <div key={b.code} className={`mini-bay ${b.cls}`}>{b.cls === 'yours' ? 'P' : b.code}</div>
          ))}
        </div>
        <div className="phone-pass">
          <div className="phone-qr" />
          <div>
            <b>Bay G-06 is yours</b>
            <span>Today · 6:00 – 8:00 PM · KA-05-MN-4321</span>
          </div>
          <div className="pass-price">
            <b>₹160</b>
            <span>2 hrs</span>
          </div>
        </div>
      </div>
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
  const totalDecks = lots.length;

  const scrollToLots = () => lotsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="view-enter">
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <span className="eyebrow">
              <span className="live-dot" />
              Bengaluru · {isLive ? 'Live availability' : 'Preview data'}
            </span>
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
              <div className="search-field where">
                <label htmlFor="search-area">Where</label>
                <select
                  id="search-area"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  aria-label="Choose an area"
                >
                  {AREAS.map((a) => (
                    <option key={a} value={a}>{a === 'All' ? 'All of Bengaluru' : a}</option>
                  ))}
                </select>
              </div>
              <div className="search-divider" aria-hidden="true" />
              <div className="search-field what">
                <label htmlFor="search-what">Search</label>
                <input
                  id="search-what"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Landmark or parking deck…"
                  aria-label="Search parking by landmark or name"
                />
              </div>
              <button type="submit" className="search-btn" aria-label="Find my bay">
                <SearchIcon />
              </button>
            </form>
            <div className="stat-chips">
              <div className="stat-chip">
                <b><CountUp value={totalFree} /></b>
                <span>slots free {serverOnline && isLive ? 'right now' : 'in preview'}</span>
              </div>
              <div className="stat-chip">
                <b><CountUp value={areasCovered} /></b>
                <span>areas covered</span>
              </div>
              <div className="stat-chip">
                <b><CountUp value={totalDecks} /></b>
                <span>parking decks</span>
              </div>
              <div className="stat-chip">
                <b>5 min</b>
                <span>free slot hold</span>
              </div>
            </div>
          </div>
          <HeroVisual totalFree={totalFree} isLive={isLive} />
        </div>
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {[0, 1].map((dup) => (
            <span className="marquee-item" key={dup}>
              {AREAS.filter((a) => a !== 'All').map((a) => <span key={a}>{a}</span>)}
              <span>Live slot maps</span>
              <span>QR passes</span>
              <span>EV charging</span>
            </span>
          ))}
        </div>
      </div>

      <section className="section wrap" ref={lotsRef} id="explore">
        <Reveal>
          <div className="section-head">
            <p className="kicker">Explore parking</p>
            <h2>Decks with a bay waiting for you</h2>
            <p>{isLive ? 'Availability updates live from the Java backend.' : 'Showing preview decks while the server wakes — live numbers replace these automatically.'}</p>
          </div>
        </Reveal>
        <Reveal delay={80}>
          <div className="chips" role="group" aria-label="Filter by area">
            {AREAS.map((a) => (
              <button key={a} type="button" className={`chip${area === a ? ' active' : ''}`} onClick={() => setArea(a)} aria-pressed={area === a}>
                {a}
              </button>
            ))}
          </div>
        </Reveal>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>No bays match that search</h3>
            <p>Try another area — new decks are added as ParkPulse grows across the city.</p>
            <p style={{ marginTop: '1.4rem' }}>
              <button type="button" className="btn btn-dark" onClick={() => { setSearch(''); setArea('All'); }}>Clear filters</button>
            </p>
          </div>
        ) : (
          <div className="lot-grid">
            {filtered.map((lot, idx) => {
              const pct = lot.totalSlots > 0 ? Math.round((lot.availableSlots / lot.totalSlots) * 100) : 0;
              const low = pct <= 25;
              return (
                <Reveal key={lot.id} delay={(idx % 3) * 110}>
                  <article className="lot-card">
                    <div className="lot-art">
                      <LotArt lot={lot} />
                      <span className="area-chip">{lot.area}</span>
                      <span className={`avail-badge${low ? ' low' : ''}`}>
                        <i aria-hidden="true" />
                        {lot.availableSlots} free
                      </span>
                    </div>
                    <div className="lot-body">
                      <div className="lot-top">
                        <div>
                          <h3>{lot.name}</h3>
                          <p className="lot-addr"><PinIcon />{lot.address}</p>
                        </div>
                        <div className="price-tag">
                          <b>{formatINR(lot.pricePerHour)}</b>
                          <span>per hour</span>
                        </div>
                      </div>
                      <div className="lot-meta">
                        <span><Stars rating={lot.rating} /> <b>{lot.rating.toFixed(1)}</b></span>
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
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        )}
      </section>

      <section className="section section-soft">
        <div className="wrap">
          <Reveal>
            <div className="section-head">
              <p className="kicker">How it works</p>
              <h2>Three steps. Zero circling.</h2>
              <p>From “where do I park?” to parked — in under a minute.</p>
            </div>
          </Reveal>
          <div className="steps">
            {[
              {
                num: '01',
                title: 'Pick your bay on the live map',
                body: 'Every deck shows a real-time floor plan. Free bays are outlined in green — tap one and Redis locks it for you for 5 minutes while you decide.',
              },
              {
                num: '02',
                title: 'Confirm & get your QR pass',
                body: 'Add your vehicle number, choose your hours, and your booking is confirmed instantly with a QR pass stored in My Bookings.',
              },
              {
                num: '03',
                title: 'Roll in, scan, park',
                body: 'Show the QR at entry. Check-in and check-out events stream through Kafka, and overstays are billed fairly by the hour.',
              },
            ].map((step, i) => (
              <Reveal key={step.num} delay={i * 120}>
                <div className="step">
                  <p className="step-num">{step.num}</p>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal delay={120}>
            <div className="tech-strip" aria-label="Technology stack">
              <span><b>Java 17</b></span><span>Spring Boot</span><span>PostgreSQL</span>
              <span>Redis holds</span><span>Kafka events</span><span>JWT auth</span><span>React + TypeScript</span>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
