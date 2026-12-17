import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context';
import { AREAS } from '../data';
import { scrollToSection } from '../hooks';
import { api } from '../api';
import { Photo } from '../components/Photo';
import { areaImage, deckImage, HERO_IMAGE } from '../images';
import type { AiRecommendation, Lot } from '../types';
import { formatINR } from '../utils';
import {
  AreaArt, ClockIcon, CountUp, ErrorBoundary, PinIcon, Reveal, SearchIcon, Stars, ThreeLoading,
} from '../components/ui';

// 3D city map (parallel-owned module; loaded lazily so three.js stays
// out of the initial bundle and a chunk failure never blanks the page).
const CityMap3D = lazy(() => import('../three/CityMap3D'));

// Real street map (Leaflet + OSM/CartoDB) — lazy chunk, never blocks paint.
const RealMap = lazy(() => import('../components/RealMap'));

function defaultArriving(): string {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  return `${String(now.getHours()).padStart(2, '0')}:00`;
}

export default function Home({ lots, isLive }: { lots: Lot[]; isLive: boolean }) {
  const { navigate, user, serverOnline } = useApp();
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('All');
  const [arriving, setArriving] = useState(defaultArriving);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [aiPicks, setAiPicks] = useState<AiRecommendation[]>([]);

  // AI recommendations: best-effort — the row simply hides on any error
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lots.filter((lot) => {
      const areaOk = area === 'All' || lot.area === area;
      const searchOk = !q || `${lot.name} ${lot.area} ${lot.address}`.toLowerCase().includes(q);
      return areaOk && searchOk;
    });
  }, [lots, search, area]);

  const areasCovered = new Set(lots.map((l) => l.area)).size;
  const totalDecks = lots.length;
  const featured = useMemo(
    () => lots.reduce<Lot | null>((best, lot) => (!best || lot.availableSlots > best.availableSlots ? lot : best), null),
    [lots],
  );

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
    <div className="view-enter">
      {/* ---------------------------------------------------------- hero */}
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <span className="live-pill">
              <span className="live-dot" />
              {isLive ? 'Live availability across Bengaluru' : 'Preview availability across Bengaluru'}
            </span>
            <h1>
              Find it. Book it. <span className="hero-yellow">Park it.</span>
            </h1>
            <p className="lede">
              Reserve a bay at a parking deck before you leave home. See open slots live,
              hold yours for 5 minutes, and roll in with a QR pass.
            </p>

            <form
              className="search-card"
              role="search"
              onSubmit={(e) => { e.preventDefault(); scrollToDecks(); }}
            >
              <div className="search-field search-where">
                <label htmlFor="search-area">Where to</label>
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
              <div className="search-field search-what">
                <label htmlFor="search-what">Deck or landmark</label>
                <input
                  id="search-what"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="e.g. Metro, Sony Signal…"
                  aria-label="Search parking by landmark or deck name"
                />
              </div>
              <div className="search-field search-when">
                <label htmlFor="search-arriving">Arriving</label>
                <input
                  id="search-arriving"
                  type="time"
                  value={arriving}
                  onChange={(e) => setArriving(e.target.value)}
                  aria-label="Arrival time"
                />
              </div>
              <button type="submit" className="btn btn-yellow search-submit">
                <SearchIcon /> Search parking
              </button>
            </form>

            <div className="hero-photo-strip" aria-hidden="true">
              <Photo src={HERO_IMAGE} alt="" area="MG Road" seed={3} eager
                badge={<span className="photo-badge">Bengaluru, parked smarter</span>} />
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-map" aria-label="3D live map of Bayzo parking decks across Bengaluru">
              {mapUnavailable ? (
                <div className="hero-map-fallback" aria-hidden="true">
                  <AreaArt area={featured?.area ?? 'MG Road'} seed={featured?.id ?? 3} />
                </div>
              ) : (
                <ErrorBoundary
                  onError={() => setMapUnavailable(true)}
                  fallback={(
                    <div className="hero-map-fallback" aria-hidden="true">
                      <AreaArt area={featured?.area ?? 'MG Road'} seed={featured?.id ?? 3} />
                    </div>
                  )}
                >
                  <Suspense fallback={<ThreeLoading label="Loading 3D live map…" />}>
                    <CityMap3D
                      lots={lots}
                      onSelectLot={(lotId: number) => navigate({ name: 'lot', id: lotId })}
                      onUnavailable={() => setMapUnavailable(true)}
                    />
                  </Suspense>
                </ErrorBoundary>
              )}
              {featured && (
                <span className="hero-badge">
                  {featured.name.toUpperCase()} · {featured.availableSlots} bays free
                </span>
              )}
              <span className="hero-chip">
                <span className="chip-pin" aria-hidden="true" />
                Your bay, held for 5 minutes
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------ stats band */}
      <section className="stats-band" aria-label="Bayzo at a glance">
        <div className="wrap stats-grid">
          <div className="stat">
            <b className="stat-figure"><CountUp value={areasCovered} /></b>
            <span className="stat-caption">areas covered</span>
          </div>
          <div className="stat">
            <b className="stat-figure"><CountUp value={totalDecks} /></b>
            <span className="stat-caption">parking decks</span>
          </div>
          <div className="stat">
            <b className="stat-figure"><CountUp value={5} /><span className="stat-unit">min</span></b>
            <span className="stat-caption">free slot hold</span>
          </div>
          <div className="stat">
            <b className="stat-figure">QR</b>
            <span className="stat-caption">pass, no paper</span>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- areas */}
      <section className="section wrap" id="areas">
        <Reveal>
          <div className="section-head">
            <p className="kicker">Browse by area</p>
            <h2>Wherever you&rsquo;re headed in Bengaluru</h2>
          </div>
        </Reveal>
        <div className="area-grid">
          {areaTiles.map((tile, idx) => (
            <Reveal key={tile.name} delay={(idx % 3) * 100}>
              <button
                type="button"
                className={`area-tile${area === tile.name ? ' active' : ''}`}
                onClick={() => pickArea(tile.name)}
                aria-label={`Show parking in ${tile.name}, ${tile.free} bays free`}
                aria-pressed={area === tile.name}
              >
                <span className="area-art" aria-hidden="true">
                  <Photo src={areaImage(tile.name)} alt="" area={tile.name} seed={tile.seed} />
                </span>
                <span className="area-foot">
                  <span className="area-name">{tile.name}</span>
                  <span className="area-free">{tile.free} bays free</span>
                </span>
              </button>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------ live map */}
      <section className="section wrap live-map-section" id="live-map">
        <Reveal>
          <div className="section-head section-head-row">
            <div>
              <p className="kicker">Live map</p>
              <h2>Every deck, on the real streets</h2>
              <p>Yellow pins show bays free right now. Tap a pin for price and booking.</p>
            </div>
            <span className="free-pill free-pill-lg">
              <i aria-hidden="true" />
              {lots.reduce((sum, l) => sum + l.availableSlots, 0)} bays free across Bengaluru
            </span>
          </div>
        </Reveal>
        <Reveal delay={60}>
          <ErrorBoundary
            fallback={(
              <div className="real-map-fallback" role="status">
                <p><b>Street map unavailable right now.</b></p>
                <p>All decks below are still bookable.</p>
              </div>
            )}
          >
            <Suspense fallback={<div className="real-map-loading real-map-suspense" role="status">Loading live street map…</div>}>
              <RealMap lots={lots} onSelectLot={(lotId: number) => navigate({ name: 'lot', id: lotId })} />
            </Suspense>
          </ErrorBoundary>
        </Reveal>
      </section>

      {/* ------------------------------------------------------- AI picks */}
      {aiPicks.length > 0 && (
        <section className="section wrap ai-picks-section" id="ai-picks">
          <Reveal>
            <div className="section-head">
              <p className="kicker">Bayzo AI</p>
              <h2>AI picks for you</h2>
              <p>Ranked live by price, free bays, rating and how quiet each deck is expected to be.</p>
            </div>
          </Reveal>
          <div className="lot-grid">
            {aiPicks.map((pick, idx) => {
              const lot: Lot = pick.lot ?? pick;
              const score = typeof pick.score === 'number'
                ? Math.round(pick.score <= 1 ? pick.score * 100 : pick.score)
                : null;
              return (
                <Reveal key={lot.id} delay={idx * 100}>
                  <article className="lot-card ai-pick-card">
                    <div className="lot-art">
                      <Photo src={deckImage(lot)} alt={`${lot.name} parking deck in ${lot.area}`}
                        area={lot.area} seed={lot.id}
                        badge={(
                          <>
                            <span className="area-chip">{lot.area}</span>
                            {score !== null && <span className="ai-score-badge">✦ {score} match</span>}
                          </>
                        )} />
                    </div>
                    <div className="lot-body">
                      <div className="lot-top">
                        <div>
                          <h3>{lot.name}</h3>
                          <p className="lot-addr"><PinIcon />{lot.address}</p>
                        </div>
                        <div className="price-tag">
                          <b>{formatINR(lot.pricePerHour)}</b>
                          <span>/hr</span>
                        </div>
                      </div>
                      {pick.reasons && pick.reasons.length > 0 && (
                        <ul className="ai-reasons">
                          {pick.reasons.slice(0, 3).map((r) => <li key={r}>{r}</li>)}
                        </ul>
                      )}
                      <div className="lot-meta-row">
                        <span className={`free-pill${lot.availableSlots === 0 ? ' full' : ''}`}>
                          <i aria-hidden="true" />
                          {lot.availableSlots} of {lot.totalSlots} free
                        </span>
                        <span className="lot-rating">
                          <Stars rating={lot.rating} /> <b>{lot.rating.toFixed(1)}</b>
                        </span>
                      </div>
                      <button type="button" className="btn btn-yellow lot-book"
                        onClick={() => navigate({ name: 'lot', id: lot.id })}>
                        Book a bay
                      </button>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </section>
      )}

      {/* --------------------------------------------------------- decks */}
      <section className="section wrap decks-section" id="find-parking">
        <Reveal>
          <div className="section-head section-head-row">
            <div>
              <p className="kicker">Recommended</p>
              <h2>Decks with a bay waiting</h2>
              <p>
                {isLive
                  ? 'Availability updates live from the Bayzo backend.'
                  : 'Showing preview decks while the server wakes — live numbers replace these automatically.'}
              </p>
            </div>
            <button type="button" className="btn btn-outline pill-btn" onClick={clearFilters}>
              See all decks
            </button>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <div className="decks-toolbar">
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
            <label className="decks-search">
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
            <p style={{ marginTop: '1.4rem' }}>
              <button type="button" className="btn btn-black" onClick={clearFilters}>Clear filters</button>
            </p>
          </div>
        ) : (
          <div className="lot-grid">
            {filtered.map((lot, idx) => (
              <Reveal key={lot.id} delay={(idx % 3) * 100}>
                <article className="lot-card">
                  <div className="lot-art">
                    <Photo src={deckImage(lot)} alt={`${lot.name} parking deck in ${lot.area}`}
                      area={lot.area} seed={lot.id}
                      badge={<span className="area-chip">{lot.area}</span>} />
                  </div>
                  <div className="lot-body">
                    <div className="lot-top">
                      <div>
                        <h3>{lot.name}</h3>
                        <p className="lot-addr"><PinIcon />{lot.address}</p>
                      </div>
                      <div className="price-tag">
                        <b>{formatINR(lot.pricePerHour)}</b>
                        <span>/hr</span>
                      </div>
                    </div>
                    <div className="tags">
                      {lot.amenities.map((a) => <span className="tag" key={a}>{a}</span>)}
                    </div>
                    <div className="lot-meta-row">
                      <span className={`free-pill${lot.availableSlots === 0 ? ' full' : ''}`}>
                        <i aria-hidden="true" />
                        {lot.availableSlots} of {lot.totalSlots} free
                      </span>
                      <span className="lot-rating">
                        <Stars rating={lot.rating} /> <b>{lot.rating.toFixed(1)}</b>
                      </span>
                      <span className="lot-hours"><ClockIcon />{lot.openHours}</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-black lot-book"
                      onClick={() => navigate({ name: 'lot', id: lot.id })}
                    >
                      Book a bay
                    </button>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        )}
      </section>

      {/* -------------------------------------------------- how it works */}
      <section className="section section-concrete" id="how-it-works">
        <div className="wrap">
          <Reveal>
            <div className="section-head">
              <p className="kicker">How it works</p>
              <h2>Parked in under a minute</h2>
            </div>
          </Reveal>
          <div className="steps">
            {[
              {
                num: '1',
                title: 'Pick a bay on the live map',
                body: 'Every deck shows its real floor plan. Tap a free bay and we hold it for you for 5 minutes.',
              },
              {
                num: '2',
                title: 'Confirm and get your pass',
                body: 'Add your vehicle number and hours, pay by UPI QR (GPay, PhonePe, Paytm), and your QR pass is ready in My Bookings.',
              },
              {
                num: '3',
                title: 'Scan at the gate and park',
                body: 'Show the QR at entry. Extend or cancel anytime, and overstays are billed fairly by the hour.',
              },
            ].map((step, i) => (
              <Reveal key={step.num} delay={i * 110}>
                <div className="step">
                  <span className="step-num" aria-hidden="true">{step.num}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------ features */}
      <section className="section features">
        <div className="wrap">
          <Reveal>
            <div className="section-head">
              <p className="kicker kicker-yellow">Why Bayzo</p>
              <h2>Built so two drivers never get one bay</h2>
            </div>
          </Reveal>
          <div className="feature-grid">
            {[
              {
                title: 'Live slot map',
                body: 'Every deck shows its floor-by-floor bays, colour-coded in real time — free, held, booked or occupied at a glance.',
                icon: (
                  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                    <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" /><path d="M9 4v14M15 6v14" />
                  </svg>
                ),
              },
              {
                title: '5-minute hold',
                body: 'Tap a free bay and the countdown keeps it safe for you while you confirm. No one else can take it.',
                icon: (
                  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2.5h6" />
                  </svg>
                ),
              },
              {
                title: 'No double bookings',
                body: 'Overlapping bookings are rejected by the server, so two drivers are never promised the same bay.',
                icon: (
                  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6l7-3z" /><path d="M9 12l2.2 2.2L15.5 10" />
                  </svg>
                ),
              },
              {
                title: 'Owner console',
                body: 'Operators see occupancy and revenue, check drivers in and out, and add new bays in seconds.',
                icon: (
                  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />
                  </svg>
                ),
              },
            ].map((feature, i) => (
              <Reveal key={feature.title} delay={(i % 2) * 110}>
                <div className="feature-card">
                  <span className="feature-icon" aria-hidden="true">{feature.icon}</span>
                  <h3>{feature.title}</h3>
                  <p>{feature.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- CTA */}
      <section className="cta" id="list-your-space">
        <div className="cta-photo" aria-hidden="true">
          <Photo src={areaImage('Koramangala')} alt="" area="Koramangala" seed={1} />
        </div>
        <div className="wrap cta-inner">
          <Reveal>
            <div>
              <h2>Run a parking deck?</h2>
              <p>List it on Bayzo and fill empty bays with drivers who already know where they&rsquo;re going.</p>
            </div>
          </Reveal>
          <Reveal delay={100}>
            <button
              type="button"
              className="btn btn-black cta-btn"
              onClick={() => navigate(
                user?.role === 'OWNER' || user?.role === 'ADMIN'
                  ? { name: 'list-space' }
                  : user ? { name: 'list-space' } : { name: 'auth' },
              )}
            >
              List your space
            </button>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
