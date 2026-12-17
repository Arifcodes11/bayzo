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
  AreaArt, ClockIcon, ErrorBoundary, PinIcon, Reveal, SearchIcon, Stars,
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

export default function Home({ lots, isLive }: { lots: Lot[]; isLive: boolean }) {
  const { navigate, user, serverOnline } = useApp();
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('All');
  const [arriving, setArriving] = useState(defaultArriving);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [aiPicks, setAiPicks] = useState<AiRecommendation[]>([]);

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
  const areasCovered = new Set(lots.map((l) => l.area)).size;

  const areaTiles = useMemo(() => {
    const known = AREAS.filter((a) => a !== 'All');
    const extra = [...new Set(lots.map((l) => l.area))].filter((a) => !known.includes(a));
    return [...known, ...extra].map((name) => {
      const inArea = lots.filter((l) => l.area === name);
      return {
        name,
        decks: inArea.length,
        free: inArea.reduce((sum, l) => sum + l.availableSlots, 0),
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

  return (
    <div className="view-enter hm">
      {/* ---------------------------------------------------------- hero */}
      <section className="hm-hero">
        <div className="wrap">
          <div className="hm-hero-grid">
            <div className="hm-hero-copy">
              <h1>
                <span className="hm-h1-seg">Find it. Book it.</span>
                <span className="hm-accent hm-h1-seg">Park it.</span>
              </h1>
              <p className="hm-lede">
                Reserve secure, verified parking decks on real streets,
                ahead of time. Zero hassle, zero circling.
              </p>
              <dl className="hm-stats" aria-label="Bayzo at a glance">
                <div><dt>{isLive ? `${lots.length}+` : '—'}</dt><dd>Decks</dd></div>
                <div><dt>{isLive ? `${areasCovered}+` : '—'}</dt><dd>Major Hubs</dd></div>
                <div><dt>{isLive ? `${lots.length ? (lots.reduce((s, l) => s + l.rating, 0) / lots.length).toFixed(1) : '—'} ★` : '—'}</dt><dd>Driver Rating</dd></div>
                <div><dt>{isLive ? '<5 Min' : '—'}</dt><dd>Average Entry</dd></div>
              </dl>
            </div>

            <figure className="hm-map-card">
              <div className="hm-map-frame" aria-label="3D live map of Bayzo parking decks across Bengaluru">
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
                      <div className="hm-map-skeleton" role="status">
                        <span className="hm-skel-pin" aria-hidden="true" />
                        <p>Loading the live 3D map…</p>
                        <span className="hm-skel-bar" aria-hidden="true" />
                        <span className="hm-skel-bar hm-skel-bar-short" aria-hidden="true" />
                      </div>
                    )}>
                      <CityMap3D
                        lots={lots}
                        onSelectLot={(lotId: number) => navigate({ name: 'lot', id: lotId })}
                        onUnavailable={() => setMapUnavailable(true)}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}
              </div>
              <figcaption className="hm-map-caption">
                <span><b>Live 3D map</b> · drag to explore, select a deck to book</span>
                <span className="hm-free-note"><i aria-hidden="true" />{isLive ? `${totalFree} free` : '— free'}</span>
              </figcaption>
            </figure>
          </div>

          <form
            className="hm-search"
            role="search"
            onSubmit={(e) => { e.preventDefault(); scrollToDecks(); }}
          >
            <div className="hm-field">
              <label htmlFor="search-area">Select City / Area</label>
              <select
                id="search-area"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                aria-label="Choose an area"
              >
                {AREAS.map((a) => (
                  <option key={a} value={a}>{a === 'All' ? 'Bengaluru' : a}</option>
                ))}
              </select>
            </div>
            <div className="hm-field">
              <label htmlFor="search-what">Destination</label>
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
              <label htmlFor="search-arriving">Date &amp; Time</label>
              <input
                id="search-arriving"
                type="time"
                value={arriving}
                onChange={(e) => setArriving(e.target.value)}
                aria-label="Arrival time"
              />
            </div>
            <button type="submit" className="btn btn-yellow hm-search-btn">
              <SearchIcon /> Search Available Decks
            </button>
          </form>
        </div>
      </section>

      {/* --------------------------------------------------------- areas */}
      <section className="hm-section hm-full hm-bg-white" id="areas">
        <Reveal>
          <div className="hm-head">
            <div>
              <h2>Wherever you&rsquo;re headed in Bengaluru</h2>
            </div>
            <p className="hm-head-sub">Discover parking decks across major districts.</p>
          </div>
        </Reveal>
        <div className="hm-area-grid">
          {areaTiles.map((tile, idx) => (
            <Reveal key={tile.name} delay={(idx % 3) * 80}>
              <button
                type="button"
                className={`hm-area-card${area === tile.name ? ' active' : ''}`}
                onClick={() => pickArea(tile.name)}
                aria-label={`Show parking in ${tile.name}, ${tile.free} bays free`}
                aria-pressed={area === tile.name}
              >
                <span className="hm-area-art" aria-hidden="true">
                  <Photo src={areaImage(tile.name)} alt="" area={tile.name} seed={tile.seed} />
                </span>
                <span className="hm-area-body">
                  <span className="hm-area-name">{tile.name}</span>
                  <span className="hm-area-meta">
                    <span>{tile.decks} {tile.decks === 1 ? 'deck' : 'decks'} · {tile.free} bays free</span>
                    <span className="hm-explore">Explore decks →</span>
                  </span>
                </span>
              </button>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ------------------------------------------- decks (AI picks merged) */}
      <section className="hm-section hm-full hm-bg-concrete" id="find-parking">
        <Reveal>
          <div className="hm-head">
            <div>
              <h2>Decks with a bay waiting</h2>
              <p className="hm-head-sub">Live availability, instant booking{aiByLotId.size > 0 ? ', top matches ranked by Bayzo AI' : ''}.</p>
            </div>
            {(area !== 'All' || search) && (
              <button type="button" className="btn btn-outline btn-sm" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </Reveal>

        <Reveal delay={40}>
          <div className="hm-toolbar">
            <div className="chips" role="group" aria-label="Filter by area">
              {AREAS.map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`chip${area === a ? ' active' : ''}`}
                  onClick={() => setArea(a)}
                  aria-pressed={area === a}
                >
                  {a}
                </button>
              ))}
            </div>
            <label className="decks-search hm-decks-search">
              <SearchIcon />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search decks…"
                aria-label="Search parking decks"
              />
            </label>
          </div>
        </Reveal>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>No bays match that search</h3>
            <p>Try another area — new decks are added as Bayzo grows across the city.</p>
            <p style={{ marginTop: '1.2rem' }}>
              <button type="button" className="btn btn-black" onClick={clearFilters}>Clear filters</button>
            </p>
          </div>
        ) : (
          <div className="hm-lot-grid">
            {filtered.map((lot, idx) => {
              const ai = aiByLotId.get(lot.id);
              const shownAmenities = lot.amenities.slice(0, 3);
              const extraAmenities = lot.amenities.length - shownAmenities.length;
              return (
                <Reveal key={lot.id} delay={(idx % 3) * 80}>
                  <article className={`hm-lot-card${ai ? ' is-ai-pick' : ''}`}>
                    <div className="hm-lot-art">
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
                    </div>
                    <div className="hm-lot-body">
                      <div className="hm-lot-top">
                        <div className="hm-lot-title">
                          <h3>{lot.name}</h3>
                          <p className="hm-lot-addr"><PinIcon />{lot.address}</p>
                        </div>
                      </div>

                      <div className="tags hm-tags">
                        {shownAmenities.map((a) => <span className="tag" key={a}>{a}</span>)}
                        {extraAmenities > 0 && <span className="tag">+{extraAmenities} more</span>}
                      </div>
                      <p className="hm-ai-note" aria-hidden={!ai || ai.reasons.length === 0}>
                        {ai && ai.reasons.length > 0 ? `✦ ${ai.reasons[0]}` : ' '}
                      </p>

                      <div className="hm-lot-rows">
                        <span><i className="hm-dot" aria-hidden="true" />{lot.availableSlots} of {lot.totalSlots} bays available</span>
                        <span>{lot.amenities.includes('EV Charging') ? '⚡ EV charging' : '🚗 Car & bike'}</span>
                        <span>Height clearance {(2.2 + (lot.id % 5) * 0.2).toFixed(1)}m</span>
                        <span className="lot-rating"><Stars rating={lot.rating} /> <b>{lot.rating.toFixed(1)}</b> · <ClockIcon />{lot.openHours}</span>
                      </div>
                      <div className="hm-lot-foot">
                        <span className="hm-price"><b>{formatINR(lot.pricePerHour)}</b><span>/hr</span></span>
                        <button
                          type="button"
                          className="btn btn-yellow hm-book"
                          onClick={() => navigate({ name: 'lot', id: lot.id })}
                        >
                          Book Bay Now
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

      {/* ------------------------------------------------------ live map */}
      <section className="hm-section hm-full hm-bg-white" id="live-map">
        <Reveal>
          <div className="hm-head">
            <div>
              <h2>Every deck, on the real streets</h2>
              <p className="hm-head-sub">Immersive, beautifully integrated live map.</p>
            </div>
            <span className="free-pill free-pill-lg">
              <i aria-hidden="true" />
              {isLive ? `${totalFree} bays free across Bengaluru` : '— bays free across Bengaluru'}
            </span>
          </div>
        </Reveal>
        <Reveal delay={40}>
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
        </Reveal>
      </section>

      {/* ------------------------------------------- how it works + why Bayzo */}
      <section className="hm-band" id="how-it-works">
        <div className="wrap hm-section">
          <Reveal>
            <div className="hm-head">
              <div>
                <h2>Parked in under a minute</h2>
              </div>
              <p className="hm-head-sub">Sleek, simple workflow — parked in four steps.</p>
            </div>
          </Reveal>

          <div className="hm-steps">
            {[
              { num: '1', title: 'Search & Locate', body: 'Find verified decks near your destination.', icon: '◎' },
              { num: '2', title: 'Reserve Instantly', body: 'Lock your bay and get a digital entry pass.', icon: '▣' },
              { num: '3', title: 'Navigate directly', body: 'In-app navigation right to the deck entrance.', icon: '➤' },
              { num: '4', title: 'Park & Exit', body: 'Automated entry, scan your QR, effortless payment.', icon: '🚗' },
            ].map((step, i) => (
              <Reveal key={step.num} delay={i * 80}>
                <div className="hm-step">
                  <span className="hm-step-num" aria-hidden="true">{step.num}</span>
                  <span className="hm-step-icon" aria-hidden="true">{step.icon}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- CTA */}
      <section className="hm-section hm-full hm-bg-concrete" id="list-your-space">
        <Reveal>
          <div className="hm-cta">
            <div className="hm-cta-copy">
              <h2>Run a parking deck?</h2>
              <p>
                Turn idle space into steady revenue. List your facility on Bengaluru&rsquo;s growing parking network — drivers book and pay before they arrive, so your bays earn even while you sleep.
              </p>
              <ul className="hm-cta-points">
                <li>Free to list — live on Bayzo in minutes</li>
                <li>UPI payments settled straight to you</li>
                <li>Gate QR scanning, zero extra hardware</li>
              </ul>
              <button
                type="button"
                className="btn btn-yellow hm-cta-btn"
                onClick={() => navigate(user ? { name: 'list-space' } : { name: 'auth' })}
              >
                List your space
              </button>
            </div>
            <div className="hm-cta-photo" aria-hidden="true">
              <Photo src="/images/hero-bengaluru.jpg" alt="" area="MG Road" seed={1} />
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
