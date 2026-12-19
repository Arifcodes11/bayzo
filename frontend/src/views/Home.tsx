import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context';
import { AREAS } from '../data';
import { scrollToSection, useScrollScenes } from '../hooks';
import { api } from '../api';
import { Photo } from '../components/Photo';
import { areaImage, deckImage } from '../images';
import type { AiRecommendation, Lot } from '../types';
import { formatINR } from '../utils';
import {
  AreaArt, ClockIcon, CountUp, ErrorBoundary, PinIcon, Reveal, SearchIcon, Stars,
} from '../components/ui';

// 3D city map — lazy so three.js stays out of the initial bundle and a
// chunk failure never blanks the page.
const CityMap3D = lazy(() => import('../three/CityMap3D'));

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
  const { rootRef, progressRef } = useScrollScenes<HTMLDivElement>();
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('All');
  const [arriving, setArriving] = useState(defaultArriving);
  const [mapUnavailable, setMapUnavailable] = useState(false);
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
    <div className="view-enter hm lx sc-root" ref={rootRef}>
      {/* Living background: parallax orbs, grid and gold light trails
          drift with page scroll (see .sc-ambient in styles.css). */}
      <div className="sc-ambient" data-scene="page" data-scene-mode="traverse" aria-hidden="true">
        <span className="sc-orb sc-orb-a" />
        <span className="sc-orb sc-orb-b" />
        <span className="sc-orb sc-orb-c" />
        <span className="sc-grid" />
        <span className="sc-trail sc-trail-a" />
        <span className="sc-trail sc-trail-b" />
      </div>
      {/* ---------------------------------------------------------- hero */}
      <section className="hm-hero lx-hero sc-hero" data-scene="hero" data-scene-mode="exit">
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
                <span className="hm-h1-seg sc-line sc-line-1">Find it.</span>{' '}
                <span className="hm-h1-seg sc-line sc-line-2">Book it.</span>
                <span className="hm-accent hm-h1-seg lx-gold-word sc-line sc-line-3">Park it.</span>
              </h1>
              <p className="hm-lede lx-lede">
                Book a parking bay <b>before you leave home</b>. Pay by UPI,
                scan your QR at the gate, and drive straight in.
                No circling. No waiting. No surprises.
              </p>
              <div className="lx-hero-ctas">
                <button type="button" className="btn btn-yellow lx-btn-shine lx-cta-main" onClick={scrollToDecks}>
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
                src="/images/hero-deck.webp"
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
              {/* Scroll scene 1: the car drives along the gold road into
                  the deck as the hero scrolls away. */}
              <span className="sc-road" aria-hidden="true"><i /></span>
              <span className="sc-car" aria-hidden="true">
                <svg viewBox="0 0 120 44" role="presentation">
                  <path className="sc-car-body" d="M6 32c1-7 6-10 15-11l9-9c2-2 5-3 9-3h24c5 0 9 2 13 6l7 6c10 1 18 4 20 9l1 4c0 2-2 3-4 3h-6a11 11 0 0 1-22 0H48a11 11 0 0 1-22 0H10c-3 0-5-2-4-5Z" />
                  <path className="sc-car-glass" d="M36 20l7-7h18v7H36Zm29 0V13h4c3 0 6 1 8 4l3 3H65Z" />
                  <circle className="sc-wheel sc-wheel-a" cx="37" cy="36" r="7" />
                  <circle className="sc-wheel sc-wheel-b" cx="83" cy="36" r="7" />
                  <circle className="sc-hub" cx="37" cy="36" r="2.6" />
                  <circle className="sc-hub" cx="83" cy="36" r="2.6" />
                </svg>
                <i className="sc-headlight" />
              </span>
            </figure>
          </div>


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

      <div className="sc-search-sticky"><div className="wrap">
        {/* Scene 1b: search stays pinned under the nav while scenes scroll. */}
        <form
          className="hm-search lx-search sc-search"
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
          <button type="submit" className="btn btn-yellow hm-search-btn lx-btn-shine">
            <SearchIcon /> Search bays
          </button>
        </form>
      </div></div>

      {/* --------------------------------------------------------- areas */}
      <section className="hm-section hm-full hm-bg-white lx-section sc-areas" id="areas" data-scene="areas" data-scene-mode="traverse">
        <Reveal>
          <div className="hm-head lx-head">
            <p className="lx-kicker"><span className="lx-kicker-no">01</span> Start with your area</p>
            <h2>Wherever you&rsquo;re headed in Bengaluru</h2>
            <p className="hm-head-sub">Tap an area — we&rsquo;ll show only decks near you, with live free-bay counts.</p>
          </div>
        </Reveal>
        <div className="sc-area-viewport"><div className="hm-area-grid lx-area-grid sc-area-track" data-glide>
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
        </div></div>
      </section>

      {/* ------------------------------------------- decks (AI picks merged) */}
      <section className="hm-section hm-full hm-bg-concrete lx-section sc-decks" id="find-parking" data-scene="decks" data-scene-mode="enter">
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
              <button type="button" className="btn btn-yellow lx-btn-shine" onClick={clearFilters}>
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
                <Reveal key={lot.id} delay={(idx % 3) * 110} className="sc-slide-r">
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
                            <CountUp value={lot.availableSlots} /> of {lot.totalSlots} bays free
                          </b>
                          <span className={`lx-avail-state lx-${level}`}>{levelText}</span>
                        </div>
                        <div className="lx-avail-bar" aria-hidden="true">
                          <span
                            className={`lx-avail-fill lx-${level}`}
                            style={{ width: `${freePct}%`, transitionDelay: `${(idx % 3) * 140}ms` }}
                          />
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
                          className="btn btn-yellow hm-book lx-btn-shine"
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

      {/* ------------------------------------------------- explore in 3D */}
      <section className="hm-section hm-full hm-bg-concrete lx-section lx-3d-section sc-city" id="explore-3d" data-scene="city" data-scene-mode="enter">
        <Reveal>
          <div className="hm-head lx-head">
            <p className="lx-kicker"><span className="lx-kicker-no">03</span> The city, lit in gold</p>
            <h2>Explore Bengaluru in 3D</h2>
            <p className="hm-head-sub">
              Drag to fly over the city. Every glowing pin is a real Bayzo deck —
              select one to see live bays and book.
            </p>
          </div>
        </Reveal>
        <Reveal delay={40}>
          <figure className="hm-map-card lx-map-card lx-3d-card">
            <div className="hm-map-frame lx-map-frame lx-3d-frame" aria-label="3D live map of Bayzo parking decks across Bengaluru">
              {mapUnavailable ? (
                <div className="hm-map-fallback" aria-hidden="true">
                  <AreaArt area="MG Road" seed={3} />
                </div>
              ) : (
                <ErrorBoundary
                  onError={() => setMapUnavailable(true)}
                  fallback={(
                    <div className="hm-map-fallback" aria-hidden="true">
                      <AreaArt area="MG Road" seed={3} />
                    </div>
                  )}
                >
                  <Suspense fallback={(
                    <div className="hm-map-skeleton lx-skeleton" role="status">
                      <span className="hm-skel-pin" aria-hidden="true" />
                      <p>Lighting up the city…</p>
                      <span className="hm-skel-bar" aria-hidden="true" />
                      <span className="hm-skel-bar hm-skel-bar-short" aria-hidden="true" />
                    </div>
                  )}>
                    <CityMap3D
                      scrollProgressRef={progressRef}
                      lots={lots}
                      onSelectLot={(lotId: number) => navigate({ name: 'lot', id: lotId })}
                      onUnavailable={() => setMapUnavailable(true)}
                    />
                  </Suspense>
                </ErrorBoundary>
              )}
            </div>
            {isLive && mostFree && (
              <button
                type="button"
                className="lx-float-card lx-float-a"
                onClick={() => navigate({ name: 'lot', id: mostFree.id })}
                aria-label={`${mostFree.name}, ${mostFree.availableSlots} bays free. View deck`}
              >
                <span className="lx-float-kicker"><span className="lx-live-dot" aria-hidden="true" /> Most bays free</span>
                <b>{mostFree.name}</b>
                <span>{mostFree.availableSlots} free · {formatINR(mostFree.pricePerHour)}/hr →</span>
              </button>
            )}
            {isLive && cheapest && cheapest.id !== mostFree?.id && (
              <button
                type="button"
                className="lx-float-card lx-float-b"
                onClick={() => navigate({ name: 'lot', id: cheapest.id })}
                aria-label={`Cheapest deck ${cheapest.name} at ${formatINR(cheapest.pricePerHour)} per hour. View deck`}
              >
                <span className="lx-float-kicker">Best price</span>
                <b>{formatINR(cheapest.pricePerHour)}/hr · {cheapest.area}</b>
                <span>{cheapest.name} →</span>
              </button>
            )}
            <figcaption className="hm-map-caption lx-map-caption">
              <span>Drag to explore · select a glowing deck to book</span>
              <span className="hm-free-note"><i aria-hidden="true" />{isLive ? `${totalFree} free` : '— free'}</span>
            </figcaption>
          </figure>
        </Reveal>
      </section>

      {/* ------------------------------------------------------ live map */}
      <section className="hm-section hm-full hm-bg-white lx-section" id="live-map">
        <Reveal>
          <div className="hm-head lx-head">
            <p className="lx-kicker"><span className="lx-kicker-no">04</span> Real streets, live counts</p>
            <h2>Every deck, on the real map</h2>
            <p className="hm-head-sub">
              Yellow pins show free bays right now. Tap a pin to see the deck,
              price and directions.
            </p>
          </div>
        </Reveal>
        <Reveal delay={40}>
          <div className="lx-map-shell">
            <span className="free-pill free-pill-lg lx-map-pill">
              <i aria-hidden="true" />
              {isLive ? `${totalFree} bays free across Bengaluru` : '— bays free across Bengaluru'}
            </span>
            <ErrorBoundary
              fallback={(
                <div className="real-map-fallback" role="status">
                  <p><b>Street map unavailable right now.</b></p>
                  <p>All decks above are still bookable.</p>
                </div>
              )}
            >
              <Suspense fallback={<div className="real-map-loading real-map-suspense hm-map-suspense" role="status">Loading live street map…</div>}>
                <RealMap lots={lots} onSelectLot={(lotId: number) => navigate({ name: 'lot', id: lotId })} />
              </Suspense>
            </ErrorBoundary>
          </div>
        </Reveal>
      </section>

      {/* ------------------------------------------------ how it works */}
      <section className="hm-band lx-band sc-how" id="how-it-works" data-scene="how" data-scene-mode="traverse" data-step-scene>
        <div className="wrap hm-section lx-section">
          <Reveal>
            <div className="hm-head lx-head lx-head-center">
              <p className="lx-kicker"><span className="lx-kicker-no">05</span> Simple, in plain words</p>
              <h2>Parked in under a minute</h2>
              <p className="hm-head-sub">Three steps. That&rsquo;s the whole app.</p>
            </div>
          </Reveal>

          <div className="sc-how-grid">
            <div className="sc-phone-wrap" aria-hidden="true">
              <div className="sc-phone">
                <span className="sc-phone-notch" />
                <div className="sc-phone-screen is-active" data-phone>
                  <p className="sc-phone-kicker">MG Road Metro Park</p>
                  <div className="sc-phone-bays">
                    {['A-01', 'A-02', 'A-03', 'A-04', 'A-05', 'A-06'].map((c, i) => (
                      <span key={c} className={i === 2 ? 'is-yours' : i % 2 ? 'is-taken' : 'is-free'}>
                        {i === 2 ? 'YOURS' : c}
                      </span>
                    ))}
                  </div>
                  <p className="sc-phone-foot">Bay A-03 locked for you</p>
                </div>
                <div className="sc-phone-screen" data-phone>
                  <p className="sc-phone-kicker">Pay by UPI</p>
                  <div className="sc-phone-qr"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
                  <p className="sc-phone-amount">₹160</p>
                  <p className="sc-phone-foot">GPay · PhonePe · any UPI app</p>
                </div>
                <div className="sc-phone-screen" data-phone>
                  <p className="sc-phone-kicker">Your QR pass</p>
                  <div className="sc-phone-qr is-pass"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
                  <p className="sc-phone-amount">BZ-7K2P9Q</p>
                  <p className="sc-phone-foot">Scan at the gate. Drive in.</p>
                </div>
              </div>
            </div>
            <div className="sc-steps-col">
              <span className="sc-gold-line" aria-hidden="true"><i /></span>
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
                <div className={`lx-step${i === 0 ? ' is-active' : ''}`} data-step>
                  <span className="lx-step-num" aria-hidden="true">{step.num}</span>
                  <span className="lx-step-icon" aria-hidden="true">{step.icon}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  {i < 2 && <span className="lx-step-arrow" aria-hidden="true">→</span>}
                </div>
              </Reveal>
            ))}
          </div>
            </div>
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
      <section className="hm-section hm-full hm-bg-white lx-section" id="why-bayzo">
        <Reveal>
          <div className="hm-head lx-head">
            <p className="lx-kicker"><span className="lx-kicker-no">06</span> Why Bayzo feels different</p>
            <h2>Built so two drivers never get one bay</h2>
            <p className="hm-head-sub">Small details, engineered seriously — so parking stops being the worst part of your trip.</p>
          </div>
        </Reveal>

        <div className="lx-bento">
          <Reveal className="lx-bento-wide">
            <article className="lx-bento-card lx-bento-hero">
              <span className="lx-bento-icon" aria-hidden="true">⬢</span>
              <h3>Your bay is locked, only for you</h3>
              <p>
                The second you book, that exact bay is held in our system and
                disappears for everyone else. No double-booking, no &ldquo;sorry,
                someone just took it&rdquo; at the gate.
              </p>
              <div className="lx-bay-demo" aria-hidden="true">
                {['A-01', 'A-02', 'A-03', 'A-04', 'A-05', 'A-06'].map((code, i) => (
                  <span key={code} className={`lx-bay${i === 2 ? ' is-yours' : i % 2 ? ' is-taken' : ' is-free'}`}>
                    {i === 2 ? 'YOURS' : code}
                  </span>
                ))}
              </div>
              <p className="lx-bento-foot">Free · Held · Booked — always clear, always live.</p>
            </article>
          </Reveal>

          <Reveal delay={80}>
            <article className="lx-bento-card">
              <span className="lx-bento-icon" aria-hidden="true">✦</span>
              <h3>AI picks your best bay</h3>
              <p>Bayzo AI ranks decks by price, distance, rating and how full they are — and explains why, in plain words.</p>
              <button type="button" className="lx-text-link" onClick={scrollToDecks}>
                See AI picks ↑
              </button>
            </article>
          </Reveal>

          <Reveal delay={140}>
            <article className="lx-bento-card">
              <span className="lx-bento-icon" aria-hidden="true">↗</span>
              <h3>Know before you go</h3>
              <p>Demand forecast shows busy hours for every deck, so you can arrive when bays are plenty.</p>
              <div className="lx-demand" aria-hidden="true">
                {[35, 55, 80, 95, 70, 45, 30, 50, 75, 60].map((h, i) => (
                  <span key={i} style={{ height: `${h}%` }} className={h > 85 ? 'is-peak' : ''} />
                ))}
              </div>
              <p className="lx-bento-foot">Peak hours glow gold.</p>
            </article>
          </Reveal>

          <Reveal delay={80}>
            <article className="lx-bento-card">
              <span className="lx-bento-icon lx-bento-icon-sm" aria-hidden="true">QR</span>
              <h3>QR pass, zero paper</h3>
              <p>One scan in, one scan out. Overstay is priced fairly per started hour, after a 15-minute grace.</p>
            </article>
          </Reveal>

          <Reveal delay={140}>
            <article className="lx-bento-card">
              <span className="lx-bento-icon" aria-hidden="true">₹</span>
              <h3>UPI, the way India pays</h3>
              <p>No cards, no wallet top-ups. Pay from the UPI app you already use, refund straight back the same way.</p>
            </article>
          </Reveal>

          <Reveal delay={200} className="lx-bento-wide">
            <article className="lx-bento-card lx-bento-owner">
              <span className="lx-bento-icon" aria-hidden="true">⌂</span>
              <h3>Empty bays become income</h3>
              <p>
                Deck owners list in minutes, watch live bookings, and get UPI
                settlements — while drivers finally find parking. The city wins both ways.
              </p>
              <div className="lx-owner-metrics" aria-label="Owner benefits">
                <span><b>{isLive ? totalFree : '—'}</b><small>bays booked live</small></span>
                <span><b>UPI</b><small>settled to you</small></span>
                <span><b>QR</b><small>gate, no hardware</small></span>
                <span><b>0</b><small>listing fee</small></span>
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
              {formatINR(topRated.pricePerHour)}/hr · {totalBays} total bays · {totalFree} free now across the network.
            </p>
          </Reveal>
        )}
      </section>

      {/* ---------------------------------------------------------- FAQ */}
      <section className="hm-section hm-full hm-bg-concrete lx-section" id="faq">
        <div className="lx-faq-wrap">
          <Reveal>
            <div className="hm-head lx-head lx-head-center">
              <p className="lx-kicker"><span className="lx-kicker-no">07</span> Questions, answered simply</p>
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
      <section className="hm-section hm-full hm-bg-white lx-section sc-owner" id="list-your-space" data-scene="owner" data-scene-mode="enter">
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
                className="btn btn-yellow hm-cta-btn lx-btn-shine"
                onClick={() => navigate(user ? { name: 'list-space' } : { name: 'auth' })}
              >
                List your space →
              </button>
            </div>
            <div className="hm-cta-photo lx-cta-photo sc-gate-scene" aria-hidden="true">
              <Photo src="/images/hero-bengaluru.jpg" alt="" area="MG Road" seed={1} />
              {/* Scene 6: barrier lifts, car drives out into the footer. */}
              <span className="sc-gate-post" />
              <span className="sc-gate-arm"><i /><i /><i /><i /></span>
              <span className="sc-gate-light" />
              <span className="sc-exit-car">
                <svg viewBox="0 0 120 44" role="presentation">
                  <path className="sc-car-body" d="M6 32c1-7 6-10 15-11l9-9c2-2 5-3 9-3h24c5 0 9 2 13 6l7 6c10 1 18 4 20 9l1 4c0 2-2 3-4 3h-6a11 11 0 0 1-22 0H48a11 11 0 0 1-22 0H10c-3 0-5-2-4-5Z" />
                  <path className="sc-car-glass" d="M36 20l7-7h18v7H36Zm29 0V13h4c3 0 6 1 8 4l3 3H65Z" />
                  <circle className="sc-wheel" cx="37" cy="36" r="7" />
                  <circle className="sc-wheel" cx="83" cy="36" r="7" />
                </svg>
              </span>
              <span className="sc-exit-road"><i /></span>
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
        <button type="button" className="btn btn-yellow lx-btn-shine" onClick={scrollToDecks}>
          Find my bay
        </button>
      </div>
    </div>
  );
}
