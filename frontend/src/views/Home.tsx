import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context';
import { AREAS } from '../data';
import { scrollToSection } from '../hooks';
import { api } from '../api';
import { Photo } from '../components/Photo';
import { areaImage, deckImage } from '../images';
import type { AiRecommendation, Lot } from '../types';
import { formatINR } from '../utils';
import {
  ClockIcon, CountUp, ErrorBoundary, PinIcon, Reveal, SearchIcon, Stars,
} from '../components/ui';

// Real street map (Leaflet + OpenStreetMap) — lazy chunk, never blocks paint.
const RealMap = lazy(() => import('../components/RealMap'));

function defaultArriving(): string {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  return `${String(now.getHours()).padStart(2, '0')}:00`;
}

interface AiPickInfo {
  score: number | null;
  reasons: string[];
}

/** Drop price-bearing reasons — the card already shows the live price. */
function cleanReasons(reasons?: string[]): string[] {
  if (!reasons) return [];
  return reasons
    .map((r) => r.trim())
    .filter((r) => r.length > 0 && !/(₹|Rs\.?\s?\d|\/hr|per hour)/i.test(r))
    .slice(0, 1);
}

const FAQS: { q: string; a: string }[] = [
  {
    q: 'Is my booking real? Will my bay actually be kept for me?',
    a: 'Yes. When you pick a bay, Bayzo locks it for you alone — no other driver can book the same bay for your time. You get a booking code and a QR pass instantly. Show the QR at the gate and drive straight in.',
  },
  {
    q: 'How do I pay?',
    a: 'With any UPI app — GPay, PhonePe, Paytm or your bank app. After choosing your bay, scan the QR code we show, pay, and enter the 12-digit UTR number from your payment receipt. Your booking confirms in seconds. No card, no wallet top-up.',
  },
  {
    q: 'What if my plans change? Can I cancel?',
    a: 'Cancel any time from My Bookings. Cancel 2 or more hours before your start time and you get a full refund. Inside 2 hours you get 50% back. After your start time the booking is non-refundable, because the bay was held empty for you.',
  },
  {
    q: 'How does gate entry work?',
    a: 'Your QR pass is your key. At the deck, the guard (or you, in the gate scanner) scans it once to check in and again to check out. Stay a little longer? Overstay is charged per started hour after a 15-minute grace period — no surprises, it is shown before you confirm.',
  },
  {
    q: 'What does the price include? Any hidden charges?',
    a: 'The price on the card is the full price per hour for that bay. No convenience fee, no surge added later. You only pay extra if you stay beyond your booked time.',
  },
  {
    q: 'I run a parking deck. How do I list it?',
    a: 'Tap "List your space", tell us about your deck, and our team verifies it. Once approved, your bays go live with live availability, UPI payments settled to you, and gate QR scanning — no new hardware needed.',
  },
];

const VOICES: { quote: string; who: string }[] = [
  {
    quote: 'Booked near MG Road from home, paid by UPI, scanned at the gate. Zero circling. This is how parking should feel.',
    who: 'Beta driver · MG Road',
  },
  {
    quote: 'The live count is the best part. I can see exactly how many bays are free before I even start the car.',
    who: 'Beta driver · Koramangala',
  },
  {
    quote: 'AI pick found me a cheaper covered bay two streets away. Saved money and the walk was shorter than searching.',
    who: 'Beta driver · Indiranagar',
  },
];

export default function Home({ lots, isLive }: { lots: Lot[]; isLive: boolean }) {
  const { navigate, user, serverOnline } = useApp();
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('All');
  const [arriving, setArriving] = useState(defaultArriving);
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [aiPicks, setAiPicks] = useState<AiRecommendation[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // AI recommendations: best-effort — badges simply hide on any error
  // (e.g. while the free-tier backend is still waking).
  useEffect(() => {
    let cancelled = false;
    api.aiRecommendations(area === 'All' ? '' : area)
      .then((data) => {
        if (!cancelled) setAiPicks(Array.isArray(data) ? data.slice(0, 3) : []);
      })
      .catch(() => { if (!cancelled) setAiPicks([]); });
    return () => { cancelled = true; };
  }, [area, serverOnline]);

  // AI picks keyed by lot id; card data always comes from the live lots
  // list so counts/prices can never disagree between sections.
  const aiByLotId = useMemo(() => {
    const map = new Map<number, AiPickInfo>();
    aiPicks.forEach((pick) => {
      const id = (pick.lot ?? pick).id;
      if (!lots.some((l) => l.id === id)) return;
      map.set(id, {
        score: typeof pick.score === 'number'
          ? Math.round(pick.score <= 1 ? pick.score * 100 : pick.score)
          : null,
        reasons: cleanReasons(pick.reasons),
      });
    });
    return map;
  }, [aiPicks, lots]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = lots.filter((lot) => {
      const areaOk = area === 'All' || lot.area === area;
      const searchOk = !q || `${lot.name} ${lot.area} ${lot.address}`.toLowerCase().includes(q);
      return areaOk && searchOk;
    });
    // AI picks first (in ranked order), then most free bays.
    const rank = new Map(aiPicks.map((p, i) => [(p.lot ?? p).id, i]));
    return [...matches].sort((a, b) => {
      const ra = rank.get(a.id);
      const rb = rank.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return b.availableSlots - a.availableSlots;
    });
  }, [lots, search, area, aiPicks]);

  const totalFree = lots.reduce((sum, l) => sum + l.availableSlots, 0);
  const totalBays = lots.reduce((sum, l) => sum + l.totalSlots, 0);
  const areasCovered = new Set(lots.map((l) => l.area)).size;
  const avgRating = lots.length ? lots.reduce((s, l) => s + l.rating, 0) / lots.length : 0;
  const cheapest = lots.length ? [...lots].sort((a, b) => a.pricePerHour - b.pricePerHour)[0] : null;
  const mostFree = lots.length ? [...lots].sort((a, b) => b.availableSlots - a.availableSlots)[0] : null;
  const topRated = lots.length ? [...lots].sort((a, b) => b.rating - a.rating)[0] : null;

  const areaTiles = useMemo(() => {
    const known = AREAS.filter((a) => a !== 'All');
    const extra = [...new Set(lots.map((l) => l.area))].filter((a) => !known.includes(a));
    return [...known, ...extra].map((name) => {
      const inArea = lots.filter((l) => l.area === name);
      return {
        name,
        decks: inArea.length,
        free: inArea.reduce((sum, l) => sum + l.availableSlots, 0),
        from: inArea.length ? Math.min(...inArea.map((l) => l.pricePerHour)) : null,
        seed: inArea[0]?.id ?? name.length,
      };
    });
  }, [lots]);

  const scrollToDecks = () => scrollToSection('find-parking');
  const pickArea = (name: string) => {
    setArea(name);
    setSearch('');
    scrollToDecks();
  };
  const clearFilters = () => {
    setSearch('');
    setArea('All');
  };

  const tickerItems = [
    ...areaTiles.map((t) => isLive ? `${t.name} · ${t.free} bays free` : `${t.name} · live soon`),
    'Pay by UPI',
    'QR gate entry',
    'Free cancellation 2 hrs before',
    'AI picks the best bay for you',
    'No circling. No surprises.',
  ];

  return (
    <div className="view-enter hm lx">
      {/* ---------------------------------------------------------- hero */}
      <section className="hm-hero lx-hero">
        <div className="lx-hero-glow" aria-hidden="true" />
        <div className="wrap">
          <div className="hm-hero-grid lx-hero-grid">
            <div className="hm-hero-copy lx-hero-copy">
              <p className="lx-eyebrow" role="status">
                <span className="lx-live-dot" aria-hidden="true" />
                {isLive
                  ? <><b>{totalFree} bays free</b>&nbsp;right now in Bengaluru</>
                  : 'Connecting to live availability…'}
              </p>
              <h1>
                <span className="hm-h1-seg">Find it. Book it.</span>
                <span className="hm-accent hm-h1-seg lx-gold-word">Park it.</span>
              </h1>
              <p className="hm-lede lx-lede">
                Book a parking bay <b>before you leave home</b>. Pay by UPI,
                scan your QR at the gate, and drive straight in.
                No circling. No waiting. No surprises.
              </p>
              <div className="lx-hero-ctas">
                <button type="button" className="btn btn-silver lx-btn-shine lx-cta-main" onClick={scrollToDecks}>
                  Find my bay →
                </button>
                <button
                  type="button"
                  className="btn lx-btn-glass"
                  onClick={() => scrollToSection('live-map')}
                >
                  <span className="lx-live-dot" aria-hidden="true" /> See live map
                </button>
              </div>
              <ul className="lx-trust" aria-label="Why drivers trust Bayzo">
                <li>✓ UPI payment</li>
                <li>✓ QR gate entry</li>
                <li>✓ Free cancellation*</li>
                <li>★ {isLive ? avgRating.toFixed(1) : '—'} driver rating</li>
              </ul>
              <dl className="hm-stats lx-stats" aria-label="Bayzo at a glance">
                <div>
                  <dt>{isLive ? <CountUp value={totalFree} /> : '—'}</dt>
                  <dd>Bays free now</dd>
                </div>
                <div>
                  <dt>{isLive ? <CountUp value={lots.length} suffix="+" /> : '—'}</dt>
                  <dd>Live decks</dd>
                </div>
                <div>
                  <dt>{isLive ? <CountUp value={areasCovered} suffix="+" /> : '—'}</dt>
                  <dd>Areas covered</dd>
                </div>
                <div>
                  <dt>{isLive ? <>&lt;5<span className="lx-stat-unit"> min</span></> : '—'}</dt>
                  <dd>Average entry</dd>
                </div>
              </dl>
            </div>

            <figure className="lx-hero-visual" aria-label="Bayzo parking deck at night with EV charging on the roof">
              <img
                className="lx-hero-deck-img"
                src="/images/hero-car-side.webp"
                alt="Glowing multi-level Bayzo parking deck at night, EV chargers on the roof"
                loading="eager"
                fetchPriority="high"
              />
              <span className="lx-hero-chip lx-chip-open" role="status">
                <span className="lx-live-dot" aria-hidden="true" />
                {isLive ? <><b>{totalFree}</b>&nbsp;Bays Open</> : 'Live bays connecting…'}
              </span>
              <span className="lx-hero-chip lx-chip-ev">
                <span className="lx-chip-bolt" aria-hidden="true">⚡</span> EV Ready
              </span>
              <button
                type="button"
                className="lx-hero-chip lx-chip-price"
                onClick={scrollToDecks}
                aria-label={isLive && cheapest ? `Decks from ${formatINR(cheapest.pricePerHour)} per hour. See decks` : 'See decks and prices'}
              >
                {isLive && cheapest ? <>from <b>{formatINR(cheapest.pricePerHour)}/hr</b></> : 'See prices'} <span aria-hidden="true">→</span>
              </button>
              <span className="car-brand-badge" aria-hidden="true">CAR</span>
            </figure>
          </div>

          <form
            className="hm-search lx-search"
            role="search"
            onSubmit={(e) => { e.preventDefault(); scrollToDecks(); }}
          >
            <div className="hm-field">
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
            <div className="hm-field">
              <label htmlFor="search-what">Near</label>
              <input
                id="search-what"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Mall, metro, landmark…"
                aria-label="Search parking by landmark or deck name"
              />
            </div>
            <div className="hm-field hm-field-time">
              <label htmlFor="search-arriving">Arriving</label>
              <input
                id="search-arriving"
                type="time"
                value={arriving}
                onChange={(e) => setArriving(e.target.value)}
                aria-label="Arrival time"
              />
            </div>
            <button type="submit" className="btn btn-silver hm-search-btn lx-btn-shine">
              <SearchIcon /> Search bays
            </button>
          </form>
        </div>

        {/* live ticker */}
        <div className="lx-ticker" aria-hidden="true">
          <div className="lx-ticker-track">
            {[0, 1].map((copy) => (
              <span className="lx-ticker-seq" key={copy}>
                {tickerItems.map((item) => (
                  <span className="lx-ticker-item" key={`${copy}-${item}`}>
                    <i aria-hidden="true">✦</i>{item}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- areas */}
      <section className="hm-section hm-full hm-bg-white lx-section" id="areas">
        <Reveal>
          <div className="hm-head lx-head">
            <p className="lx-kicker"><span className="lx-kicker-no">01</span> Start with your area</p>
            <h2>Wherever you&rsquo;re headed in Bengaluru</h2>
            <p className="hm-head-sub">Tap an area — we&rsquo;ll show only decks near you, with live free-bay counts.</p>
          </div>
        </Reveal>
        <div className="hm-area-grid lx-area-grid">
          {areaTiles.map((tile, idx) => (
            <Reveal key={tile.name} delay={(idx % 3) * 80}>
              <button
                type="button"
                className={`hm-area-card lx-area-card${area === tile.name ? ' active' : ''}`}
                onClick={() => pickArea(tile.name)}
                aria-label={isLive ? `Show parking in ${tile.name}, ${tile.free} bays free` : `Show parking in ${tile.name}`}
                aria-pressed={area === tile.name}
              >
                <span className="hm-area-art lx-area-art" aria-hidden="true">
                  <Photo src={areaImage(tile.name)} alt="" area={tile.name} seed={tile.seed} />
                  <span className="lx-area-free">
                    <span className="lx-live-dot" aria-hidden="true" />{isLive ? `${tile.free} free` : '— free'}
                  </span>
                </span>
                <span className="hm-area-body">
                  <span className="hm-area-name">{tile.name}</span>
                  <span className="hm-area-meta">
                    <span>
                      {tile.decks} {tile.decks === 1 ? 'deck' : 'decks'}
                      {tile.from !== null ? ` · from ${formatINR(tile.from)}/hr` : ''}
                    </span>
                    <span className="hm-explore">Explore decks →</span>
                  </span>
                </span>
              </button>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ------------------------------------------- decks (AI picks merged) */}
      <section className="hm-section hm-full hm-bg-concrete lx-section" id="find-parking">
        <Reveal>
          <div className="hm-head lx-head">
            <p className="lx-kicker"><span className="lx-kicker-no">02</span> Live availability</p>
            <h2>Decks with a bay waiting for you</h2>
            <p className="hm-head-sub">
              Real counts, updated live. The bar shows how full each deck is —
              green means plenty of room{aiByLotId.size > 0 ? '. ✦ AI picks are ranked best-first for you' : ''}.
            </p>
          </div>
        </Reveal>

        <Reveal delay={40}>
          <div className="hm-toolbar lx-toolbar">
            <div className="chips" role="group" aria-label="Filter by area">
              {AREAS.map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`chip lx-chip${area === a ? ' active' : ''}`}
                  onClick={() => setArea(a)}
                  aria-pressed={area === a}
                >
                  {a}
                </button>
              ))}
            </div>
            <label className="decks-search hm-decks-search lx-decks-search">
              <SearchIcon />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search decks…"
                aria-label="Search parking decks"
              />
            </label>
            {(area !== 'All' || search) && (
              <button type="button" className="btn btn-outline btn-sm" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </Reveal>

        {!isLive ? (
          <div className="hm-lot-grid lx-lot-grid" role="status" aria-label="Loading live decks">
            {[0, 1, 2].map((i) => (
              <div className="lx-skel-card" key={i} aria-hidden="true">
                <span className="lx-skel-img" />
                <span className="hm-skel-bar" />
                <span className="hm-skel-bar hm-skel-bar-short" />
                <span className="hm-skel-bar" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state lx-empty">
            <p className="lx-empty-icon" aria-hidden="true">P</p>
            <h3>No bays match that search — yet</h3>
            <p>Try another area. New decks join Bayzo as the city grows.</p>
            <p style={{ marginTop: '1.2rem' }}>
              <button type="button" className="btn btn-silver lx-btn-shine" onClick={clearFilters}>
                Show all decks
              </button>
            </p>
          </div>
        ) : (
          <div className="hm-lot-grid lx-lot-grid">
            {filtered.map((lot, idx) => {
              const ai = aiByLotId.get(lot.id);
              const shownAmenities = lot.amenities.slice(0, 3);
              const extraAmenities = lot.amenities.length - shownAmenities.length;
              const freePct = lot.totalSlots > 0
                ? Math.round((lot.availableSlots / lot.totalSlots) * 100)
                : 0;
              const level = lot.availableSlots === 0 ? 'full' : freePct >= 40 ? 'plenty' : freePct >= 15 ? 'filling' : 'last';
              const levelText = lot.availableSlots === 0
                ? 'Full right now'
                : level === 'plenty' ? 'Plenty of room'
                  : level === 'filling' ? 'Filling up' : 'Last few bays';
              return (
                <Reveal key={lot.id} delay={(idx % 3) * 80}>
                  <article className={`hm-lot-card lx-lot-card${ai ? ' is-ai-pick' : ''}`}>
                    <div className="hm-lot-art lx-lot-art">
                      <Photo
                        src={deckImage(lot)}
                        alt={`${lot.name} parking deck in ${lot.area}`}
                        area={lot.area}
                        seed={lot.id}
                        badge={(
                          <>
                            <span className="hm-area-chip">{lot.amenities.includes('Covered') ? 'Multi-level' : 'Open lot'}</span>
                            {ai ? (
                              <span className="hm-ai-badge">
                                ✦ AI pick{ai.score !== null ? ` · ${ai.score} match` : ''}
                              </span>
                            ) : (
                              <span className="hm-ai-badge hm-instant-badge">⚡ Instant booking</span>
                            )}
                          </>
                        )}
                      />
                      <span className="lx-lot-price-tag">{formatINR(lot.pricePerHour)}<small>/hr</small></span>
                    </div>
                    <div className="hm-lot-body lx-lot-body">
                      <div className="hm-lot-top">
                        <div className="hm-lot-title">
                          <h3>{lot.name}</h3>
                          <p className="hm-lot-addr"><PinIcon />{lot.area} · {lot.address}</p>
                        </div>
                        <span className="lx-rating" title={`Rated ${lot.rating.toFixed(1)} out of 5`}>
                          <Stars rating={lot.rating} /> {lot.rating.toFixed(1)}
                        </span>
                      </div>

                      <div className="lx-avail" aria-label={`${lot.availableSlots} of ${lot.totalSlots} bays free. ${levelText}.`}>
                        <div className="lx-avail-head">
                          <b className={`lx-avail-count lx-${level}`}>
                            {lot.availableSlots} of {lot.totalSlots} bays free
                          </b>
                          <span className={`lx-avail-state lx-${level}`}>{levelText}</span>
                        </div>
                        <div className="lx-avail-bar" aria-hidden="true">
                          <span className={`lx-avail-fill lx-${level}`} style={{ width: `${freePct}%` }} />
                        </div>
                      </div>

                      <div className="tags hm-tags">
                        {shownAmenities.map((a) => <span className="tag" key={a}>{a}</span>)}
                        {extraAmenities > 0 && <span className="tag">+{extraAmenities} more</span>}
                      </div>
                      <p className="hm-ai-note" aria-hidden={!ai || ai.reasons.length === 0}>
                        {ai && ai.reasons.length > 0 ? `✦ ${ai.reasons[0]}` : ' '}
                      </p>

                      <div className="lx-lot-meta">
                        <span>{lot.amenities.includes('EV Charging') ? '⚡ EV charging' : 'Car & bike'}</span>
                        <span><ClockIcon /> {lot.openHours}</span>
                        <span>Height {(2.2 + (lot.id % 5) * 0.2).toFixed(1)}m</span>
                      </div>
                      <div className="hm-lot-foot lx-lot-foot">
                        <span className="hm-price"><b>{formatINR(lot.pricePerHour)}</b><span>/hr · all-in</span></span>
                        <button
                          type="button"
                          className="btn btn-silver hm-book lx-btn-shine"
                          disabled={lot.availableSlots === 0}
                          onClick={() => navigate({ name: 'lot', id: lot.id })}
                        >
                          {lot.availableSlots === 0 ? 'Full' : 'Book this bay'}
                        </button>
                      </div>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        )}
      </section>

      {/* ------------------------------------------- live deck explorer */}
      <section className="hm-section hm-full lx-section lx-explorer-section" id="live-map">
        <Reveal>
          <div className="hm-head lx-head">
            <p className="lx-kicker"><span className="lx-kicker-no">03</span> Real streets, live counts</p>
            <h2>Explore Bengaluru decks, live</h2>
            <p className="hm-head-sub">
              Real map, real bays. Pick a deck on the map or in the list —
              counts, prices and directions stay in sync.
            </p>
          </div>
        </Reveal>
        <Reveal delay={40}>
          <div className="lx-explorer">
            <div className="lx-explorer-map">
              <span className="free-pill free-pill-lg lx-map-pill">
                <i aria-hidden="true" />
                {isLive ? `${totalFree} bays free across Bengaluru` : '— bays free across Bengaluru'}
              </span>
              <ErrorBoundary
                fallback={(
                  <div className="real-map-fallback" role="status">
                    <p><b>Street map unavailable right now.</b></p>
                    <p>All decks in the list are still bookable.</p>
                  </div>
                )}
              >
                <Suspense fallback={<div className="real-map-loading real-map-suspense hm-map-suspense" role="status">Loading live street map…</div>}>
                  <RealMap lots={lots} onSelectLot={(lotId: number) => setSelectedLotId(lotId)} />
                </Suspense>
              </ErrorBoundary>
            </div>
            <aside className="lx-explorer-list" aria-label="Live Bayzo decks">
              <div className="lx-explorer-accent" aria-hidden="true">
                <img src="/images/car-top.webp" alt="" loading="lazy" />
                <span>{isLive ? `${lots.length} decks · ${totalBays} bays` : 'Live decks'}</span>
                <span className="car-brand-badge car-brand-badge-sm">CAR</span>
              </div>
              <div className="lx-explorer-rows">
                {lots.map((lot) => {
                  const active = (selectedLotId ?? mostFree?.id) === lot.id;
                  const pct = lot.totalSlots ? Math.round((lot.availableSlots / lot.totalSlots) * 100) : 0;
                  return (
                    <div
                      key={lot.id}
                      className={`lx-explorer-row${active ? ' is-active' : ''}`}
                      onMouseEnter={() => setSelectedLotId(lot.id)}
                    >
                      <button type="button" className="lx-explorer-main" onClick={() => setSelectedLotId(lot.id)}>
                        <span className="lx-explorer-name">{lot.name}<small>{lot.area}</small></span>
                        <span className="lx-explorer-meta">
                          <b className={lot.availableSlots ? 'is-free' : 'is-full'}>
                            {lot.availableSlots ? `${lot.availableSlots} free` : 'Full'}
                          </b>
                          <small>{formatINR(lot.pricePerHour)}/hr · ★ {lot.rating.toFixed(1)}</small>
                        </span>
                        <span className="lx-explorer-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
                      </button>
                      {active && (
                        <button
                          type="button"
                          className="btn btn-silver lx-explorer-book"
                          disabled={lot.availableSlots === 0}
                          onClick={() => navigate({ name: 'lot', id: lot.id })}
                        >
                          {lot.availableSlots === 0 ? 'Full' : 'Book this bay →'}
                        </button>
                      )}
                    </div>
                  );
                })}
                {!lots.length && <p className="lx-explorer-empty">Connecting to live availability…</p>}
              </div>
            </aside>
          </div>
        </Reveal>
      </section>

      {/* ------------------------------------------------ how it works */}
      <section className="hm-band lx-band" id="how-it-works">
        <div className="wrap hm-section lx-section">
          <Reveal>
            <div className="hm-head lx-head lx-head-center">
              <p className="lx-kicker"><span className="lx-kicker-no">04</span> Simple, in plain words</p>
              <h2>Parked in under a minute</h2>
              <p className="hm-head-sub">Three steps. That&rsquo;s the whole app.</p>
            </div>
          </Reveal>

          <div className="lx-steps">
            {[
              {
                num: '1', icon: 'P', title: 'Pick your bay',
                body: 'Choose a deck near where you are going and tap a free bay. We lock it for you alone — nobody else can take it.',
              },
              {
                num: '2', icon: '₹', title: 'Pay by UPI',
                body: 'Scan the QR with GPay, PhonePe or any UPI app. Enter the UTR number and your booking is confirmed instantly.',
              },
              {
                num: '3', icon: 'QR', title: 'Scan QR at the gate',
                body: 'Show your QR pass at entry, park, and scan again when you leave. Done — no cash, no tickets, no circling.',
              },
            ].map((step, i) => (
              <Reveal key={step.num} delay={i * 110}>
                <div className="lx-step">
                  <span className="lx-step-num" aria-hidden="true">{step.num}</span>
                  <span className="lx-step-icon" aria-hidden="true">{step.icon}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  {i < 2 && <span className="lx-step-arrow" aria-hidden="true">→</span>}
                </div>
              </Reveal>
            ))}
          </div>

          <Reveal delay={120}>
            <div className="lx-price-strip" role="note">
              <span><b>Honest pricing:</b> the price on the card is the full price.</span>
              <span>No convenience fee</span>
              <span>No surge later</span>
              <span>Full refund if you cancel 2+ hrs early</span>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------------------------------------------- why Bayzo */}
      <section className="hm-section hm-full lx-section why-premium why-x" id="why-bayzo">
        <Reveal>
          <div className="hm-head lx-head">
            <p className="lx-kicker"><span className="lx-kicker-no">05</span> Why Bayzo feels different</p>
            <h2>Built so two drivers never get one bay</h2>
            <p className="hm-head-sub">From the tap that locks your bay to the scan that opens the gate — every second is engineered, live and visible. No circling. No guessing. No &ldquo;sorry, it just filled up.&rdquo;</p>
          </div>
        </Reveal>

        <div className="why-live-strip" role="status" aria-label="Live Bayzo network">
          <span className="why-live-dot" aria-hidden="true" />
          <b>{isLive ? 'Live network' : 'Connecting live'}</b>
          <span>{isLive ? `${totalFree} bays free now` : 'fetching free bays…'}</span>
          <span>{isLive ? `${lots.length} decks · ${totalBays} bays` : 'Bengaluru decks'}</span>
          <span>{cheapest ? `from ${formatINR(cheapest.pricePerHour)}/hr` : 'honest hourly pricing'}</span>
          <span>{avgRating ? `★ ${avgRating.toFixed(1)} average rating` : 'rated by drivers'}</span>
        </div>

        <div className="lx-bento">
          <Reveal className="lx-bento-wide">
            <article className="lx-bento-card lx-bento-hero why-lock-card">
              <div className="why-card-top">
                <span className="lx-bento-icon" aria-hidden="true">⬢</span>
                <span className="why-hold-chip"><i aria-hidden="true" /> Bay held for you · 10:00 to pay</span>
              </div>
              <h3>Your bay is locked, only for you</h3>
              <p>
                The second you book, that exact bay is held in our system and
                disappears for everyone else. A row lock in the database means
                even two taps in the same second can never sell one bay twice —
                no double-booking, no gate-side surprise.
              </p>

              <div className="lx-bay-demo why-bays" aria-hidden="true">
                {[
                  { code: 'A-01', state: 'is-free', label: 'FREE' },
                  { code: 'A-02', state: 'is-taken', label: 'TAKEN' },
                  { code: 'A-03', state: 'is-yours', label: '🔒 YOURS' },
                  { code: 'A-04', state: 'is-free', label: 'FREE' },
                  { code: 'A-05', state: 'is-taken', label: 'TAKEN' },
                  { code: 'A-06', state: 'is-free', label: 'FREE' },
                ].map((bay) => (
                  <span key={bay.code} className={`lx-bay ${bay.state}`}>
                    <b>{bay.code}</b><small>{bay.label}</small>
                  </span>
                ))}
              </div>
              <p className="why-legend" aria-hidden="true"><span className="is-free">Free</span><span className="is-yours">Locked for you</span><span className="is-taken">Taken</span><em>always clear, always live</em></p>

              <ol className="why-journey" aria-label="How the bay lock works">
                {[
                  { t: 'You book', d: 'Pick deck, time, bay' },
                  { t: 'Bay locks', d: 'Held 10 min, only yours' },
                  { t: 'QR pass issued', d: 'Code BZ-••••••, instant' },
                  { t: 'Gate scan', d: 'Drive in, no paper' },
                ].map((step, i) => (
                  <li key={step.t} style={{ animationDelay: `${i * 0.9}s` }}>
                    <span className="why-journey-dot" aria-hidden="true">{i + 1}</span>
                    <b>{step.t}</b><small>{step.d}</small>
                  </li>
                ))}
              </ol>

              <div className="why-lock-foot">
                <div className="why-car-strip" aria-hidden="true">
                  <img src="/images/car-top.webp" alt="" loading="lazy" />
                  <span className="why-live-chip">● LIVE BAY LOCK</span>
                  <span className="why-ticket">A-03 · YOURS</span>
                  <span className="car-brand-badge car-brand-badge-sm">CAR</span>
                </div>
                <dl className="why-lock-stats">
                  <div><dt>{isLive ? totalFree : '—'}</dt><dd>bays free right now</dd></div>
                  <div><dt>{isLive ? lots.length : '—'}</dt><dd>live decks, Bengaluru</dd></div>
                  <div><dt>10 min</dt><dd>payment hold window</dd></div>
                  <div><dt>0</dt><dd>double-booked bays</dd></div>
                </dl>
              </div>
            </article>
          </Reveal>

          <Reveal delay={80}>
            <article className="lx-bento-card why-detail-card">
              <span className="lx-bento-icon" aria-hidden="true">✦</span>
              <h3>AI picks your best bay</h3>
              <p>Bayzo AI ranks every deck by price, distance, rating and how full it is right now — then explains the pick in plain words, not a black box.</p>
              <div className="why-rank" aria-hidden="true">
                <span><b>1</b> Best value <em>92</em><i style={{width:'92%'}} /></span>
                <span><b>2</b> Closest <em>76</em><i style={{width:'76%'}} /></span>
                <span><b>3</b> Most free <em>64</em><i style={{width:'64%'}} /></span>
              </div>
              <p className="why-chip-row" aria-hidden="true"><span>₹ price</span><span>◎ distance</span><span>★ rating</span><span>▦ fullness</span></p>
              <button type="button" className="lx-text-link" onClick={scrollToDecks}>
                See AI picks ↑
              </button>
            </article>
          </Reveal>

          <Reveal delay={140}>
            <article className="lx-bento-card why-detail-card">
              <span className="lx-bento-icon" aria-hidden="true">↗</span>
              <h3>Know before you go</h3>
              <p>Demand forecast shows the busy hours for every deck, so you arrive when bays are plenty — or book ahead when the peak glows.</p>
              <div className="lx-demand why-demand" aria-hidden="true">
                {[35, 55, 80, 95, 70, 45, 30, 50, 75, 60].map((h, i) => (
                  <span key={i} style={{ height: `${h}%`, animationDelay: `${i * 0.08}s` }} className={h > 85 ? 'is-peak' : ''} />
                ))}
              </div>
              <p className="why-demand-axis" aria-hidden="true"><span>6 AM</span><span>peak 9 AM</span><span>6 PM</span></p>
              <p className="why-chip-row" aria-hidden="true"><span>Best window · before 8 AM</span><span>Peak glows blue</span></p>
            </article>
          </Reveal>

          <Reveal delay={80}>
            <article className="lx-bento-card why-detail-card">
              <span className="lx-bento-icon lx-bento-icon-sm" aria-hidden="true">QR</span>
              <h3>QR pass, zero paper</h3>
              <p>Your booking code becomes a QR key. One scan in, one scan out — the gate toggles check-in and check-out automatically.</p>
              <div className="why-qr-row" aria-hidden="true">
                <div className="why-qr">{Array.from({length:49}).map((_,i)=><i key={i} className={(i*7+i*i)%3?'on':''} />)}<span className="why-scan-line" /></div>
                <ol className="why-mini-steps">
                  <li><b>Scan in</b><small>gate opens, timer starts</small></li>
                  <li><b>Park</b><small>your locked bay waits</small></li>
                  <li><b>Scan out</b><small>15-min grace, then fair hourly overstay</small></li>
                </ol>
              </div>
            </article>
          </Reveal>

          <Reveal delay={140}>
            <article className="lx-bento-card why-detail-card">
              <span className="lx-bento-icon" aria-hidden="true">₹</span>
              <h3>UPI, the way India pays</h3>
              <p>No cards, no wallet top-ups, no convenience fee. Pay from the UPI app already on your phone; refunds travel straight back the same way.</p>
              <ol className="why-pay-flow" aria-hidden="true">
                <li>Scan QR</li><li>Pay UPI</li><li>Enter UTR</li><li>Confirmed ✓</li>
              </ol>
              <div className="why-upi" aria-hidden="true"><span>GPay</span><span>PhonePe</span><span>Paytm</span><b>₹0 fees</b></div>
              <p className="lx-bento-foot">Full refund 2+ hrs before start · 50% inside 2 hrs.</p>
            </article>
          </Reveal>

          <Reveal delay={200} className="lx-bento-wide">
            <article className="lx-bento-card lx-bento-owner why-detail-card">
              <span className="lx-bento-icon" aria-hidden="true">⌂</span>
              <h3>Empty bays become income</h3>
              <p>
                Deck owners list in minutes, pass a quick verification, then watch
                live bookings land while UPI settlements flow straight to them.
                Drivers finally find parking, owners finally fill bays — the city wins both ways.
              </p>
              <ol className="why-pay-flow why-owner-flow" aria-hidden="true">
                <li>List deck</li><li>Verified</li><li>Bays go live</li><li>UPI settled</li>
              </ol>
              <div className="lx-owner-metrics" aria-label="Owner benefits">
                <span><b>{isLive ? totalFree : '—'}</b><small>bays free live now</small></span>
                <span><b>UPI</b><small>settled to you</small></span>
                <span><b>QR</b><small>gate, no hardware</small></span>
                <span><b>₹0</b><small>listing fee</small></span>
              </div>
              <button
                type="button"
                className="lx-text-link"
                onClick={() => navigate(user ? { name: 'list-space' } : { name: 'auth' })}
              >
                List your deck →
              </button>
            </article>
          </Reveal>
        </div>

        {/* voices */}
        <div className="lx-voices">
          {VOICES.map((voice, i) => (
            <Reveal key={voice.who} delay={i * 90}>
              <figure className="lx-voice">
                <span className="lx-voice-stars" aria-label="Rated 5 out of 5">★★★★★</span>
                <blockquote>&ldquo;{voice.quote}&rdquo;</blockquote>
                <figcaption>{voice.who} · early Bayzo beta</figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
        {isLive && topRated && (
          <Reveal>
            <p className="lx-voices-note">
              Highest rated right now: <b>{topRated.name}</b> in {topRated.area} · ★ {topRated.rating.toFixed(1)} ·{' '}
              {formatINR(topRated.pricePerHour)}/hr · {totalBays} total bays · {totalFree} free now across {areasCovered} areas.
            </p>
          </Reveal>
        )}
      </section>

      {/* ---------------------------------------------------------- FAQ */}
      <section className="hm-section hm-full hm-bg-concrete lx-section" id="faq">
        <div className="lx-faq-wrap">
          <Reveal>
            <div className="hm-head lx-head lx-head-center">
              <p className="lx-kicker"><span className="lx-kicker-no">06</span> Questions, answered simply</p>
              <h2>Everything drivers ask us</h2>
              <p className="hm-head-sub">No fine print. If it matters, it&rsquo;s written here.</p>
            </div>
          </Reveal>
          <div className="lx-faq-list">
            {FAQS.map((faq, i) => {
              const open = openFaq === i;
              return (
                <Reveal key={faq.q} delay={Math.min(i, 3) * 60}>
                  <div className={`lx-faq${open ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="lx-faq-q"
                      aria-expanded={open}
                      aria-controls={`faq-panel-${i}`}
                      onClick={() => setOpenFaq(open ? null : i)}
                    >
                      <span>{faq.q}</span>
                      <span className="lx-faq-chevron" aria-hidden="true">⌄</span>
                    </button>
                    <div id={`faq-panel-${i}`} className="lx-faq-a" hidden={!open}>
                      <p>{faq.a}</p>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
          <Reveal>
            <p className="lx-faq-foot">
              Still unsure? Tap <b>✦ Ask AI</b> — our assistant answers using live deck data.
            </p>
          </Reveal>
        </div>
      </section>

      {/* ----------------------------------------------------------- CTA */}
      <section className="hm-section hm-full lx-section hm-bg-owner" id="list-your-space">
        <Reveal>
          <div className="hm-cta lx-cta">
            <div className="hm-cta-copy">
              <p className="lx-kicker lx-kicker-light">For deck owners</p>
              <h2>Run a parking deck?<br />Let it earn while you sleep.</h2>
              <p>
                Drivers book and pay before they arrive. Your empty bays become
                steady income — with live bookings, UPI settlements and gate QR
                scanning built in.
              </p>
              <ul className="hm-cta-points">
                <li>Free to list — live in minutes after verification</li>
                <li>UPI payments settled straight to you</li>
                <li>Gate QR scanning, zero extra hardware</li>
              </ul>
              <div className="lx-cta-stats" aria-label="Bayzo owner numbers">
                <span><b>{isLive ? lots.length : '—'}</b><small>live decks</small></span>
                <span><b>{isLive ? totalBays : '—'}</b><small>total bays</small></span>
                <span><b>{isLive ? totalFree : '—'}</b><small>free right now</small></span>
                <span><b>★ {isLive ? avgRating.toFixed(1) : '—'}</b><small>driver rating</small></span>
              </div>
              <button
                type="button"
                className="btn btn-silver hm-cta-btn lx-btn-shine"
                onClick={() => navigate(user ? { name: 'list-space' } : { name: 'auth' })}
              >
                List your space →
              </button>
            </div>
            <div
              className="hm-cta-photo lx-cta-photo owner-car-photo"
              aria-hidden="true"
              style={{ backgroundImage: "url('/images/owner-car-rear.webp')" }}
            >
              <span className="car-brand-badge">CAR</span>
            </div>
          </div>
        </Reveal>
      </section>

      {/* sticky mobile CTA */}
      <div className="lx-mobile-cta" role="region" aria-label="Quick actions">
        <span>
          <b>{isLive ? `${totalFree} bays free` : 'Live bays'}</b>
          <small>in Bengaluru now</small>
        </span>
        <button type="button" className="btn btn-silver lx-btn-shine" onClick={scrollToDecks}>
          Find my bay
        </button>
      </div>
    </div>
  );
}
