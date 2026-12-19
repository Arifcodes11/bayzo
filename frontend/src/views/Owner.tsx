import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from '../api';
import { Photo } from '../components/Photo';
import { Reveal } from '../components/ui';
import { useApp } from '../context';
import { AREAS, AREA_COORDS } from '../data';
import { HERO_IMAGE, deckImage } from '../images';
import type { Booking, OwnerDeck } from '../types';
import { formatDateTime, formatINR, statusClass, statusLabel } from '../utils';

const AMENITY_OPTIONS = [
  'EV Charging', 'CCTV', 'Covered', '24×7', 'Valet', 'Security', 'Bike Zone', 'Car Wash', 'Wheelchair Access',
];

function isOwnerRole(role?: string): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

function deckStatus(deck: OwnerDeck): string {
  return deck.approvalStatus || deck.status || 'APPROVED';
}

/* ---------------------------------------------------------- list space */
export function ListSpace() {
  const { user, navigate, toast } = useApp();
  const [form, setForm] = useState({
    name: '',
    area: 'Koramangala',
    address: '',
    latitude: String(AREA_COORDS.Koramangala.latitude),
    longitude: String(AREA_COORDS.Koramangala.longitude),
    pricePerHour: '50',
    totalBays: '20',
    evBays: '2',
    photoUrl: '',
  });
  const [amenities, setAmenities] = useState<string[]>(['CCTV', 'Covered']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<OwnerDeck | null>(null);
  const [locating, setLocating] = useState(false);

  const set = (key: keyof typeof form, value: string) => {
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === 'area' && AREA_COORDS[value]) {
        next.latitude = String(AREA_COORDS[value].latitude);
        next.longitude = String(AREA_COORDS[value].longitude);
      }
      return next;
    });
  };

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      toast('Geolocation is not available in this browser — enter coordinates manually.', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setLocating(false);
        toast('Location pinned from your device.', 'success');
      },
      () => {
        setLocating(false);
        toast('Could not read your location. Check permission, or type coordinates manually.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const price = Number(form.pricePerHour);
    const totalBays = Number(form.totalBays);
    const evBays = Number(form.evBays);
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    if (form.name.trim().length < 3) { setError('Give your deck a name (at least 3 characters).'); return; }
    if (form.address.trim().length < 5) { setError('Enter the deck address so drivers can find it.'); return; }
    if (!(price > 0)) { setError('Enter a valid hourly price.'); return; }
    if (!(totalBays >= 1)) { setError('Total bays must be at least 1.'); return; }
    if (evBays < 0 || evBays > totalBays) { setError('EV bays cannot exceed total bays.'); return; }
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      setError('Latitude must be −90…90 and longitude −180…180.');
      return;
    }
    if (form.photoUrl.trim() && !/^https?:\/\//i.test(form.photoUrl.trim())) {
      setError('Photo URL must start with http:// or https:// (or leave it blank).');
      return;
    }
    setBusy(true);
    try {
      const created = await api.createOwnerDeck({
        name: form.name.trim(),
        area: form.area,
        address: form.address.trim(),
        latitude,
        longitude,
        pricePerHour: price,
        amenities,
        totalBays,
        evBays,
        ...(form.photoUrl.trim() ? { photoUrl: form.photoUrl.trim() } : {}),
      });
      setSubmitted(created);
      toast('Deck submitted! It goes live once Bayzo approves it.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit your deck. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="wrap section view-enter">
        <div className="empty-state">
          <h3>List your space on Bayzo</h3>
          <p>Create a free owner account, add your deck, and fill empty bays with drivers who already know where they&rsquo;re going.</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-yellow" onClick={() => navigate({ name: 'auth' })}>
              Sign up as an owner
            </button>
          </p>
        </div>
      </div>
    );
  }

  if (!isOwnerRole(user.role)) {
    return (
      <div className="wrap section view-enter">
        <div className="empty-state">
          <h3>Owner account needed</h3>
          <p>
            You&rsquo;re signed in as a driver ({user.email}). Listing a deck needs an owner account —
            sign up with the Owner role (demo: owner@bayzo.app) and come back here.
          </p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-yellow" onClick={() => navigate({ name: 'auth' })}>
              Switch account
            </button>
          </p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="wrap section view-enter">
        <div className="empty-state owner-success">
          <span className="payment-check" aria-hidden="true">✓</span>
          <h3>“{submitted.name}” is pending approval</h3>
          <p>
            Thanks, {user.name.split(' ')[0]}. Our team reviews new decks for location and pricing,
            then it appears on the live map for drivers to book. You&rsquo;ll get a notification either way.
          </p>
          <p className="owner-success-meta">
            <span className={statusClass(deckStatus(submitted))}>{statusLabel(deckStatus(submitted))}</span>
            <span>{submitted.area} · {formatINR(submitted.pricePerHour)}/hr · {submitted.totalBays ?? submitted.totalSlots} bays</span>
          </p>
          <p style={{ marginTop: '1.4rem', display: 'flex', gap: '.7rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-yellow" onClick={() => navigate({ name: 'owner' })}>
              Go to owner dashboard
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setSubmitted(null)}>
              List another deck
            </button>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap section view-enter">
      <div className="section-head">
        <p className="kicker">List your space</p>
        <h2>Turn empty bays into earnings</h2>
        <p>Tell drivers where your deck is and what it offers. Approval usually takes a day.</p>
      </div>

      <div className="owner-layout">
        <form className="panel owner-form" onSubmit={(e) => void submit(e)} noValidate>
          {error && <div className="form-error" role="alert">{error}</div>}

          <div className="field">
            <label htmlFor="deck-name">Deck name</label>
            <input id="deck-name" value={form.name} onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Church Street Parking Tower" />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="deck-area">Area</label>
              <select id="deck-area" value={form.area} onChange={(e) => set('area', e.target.value)}>
                {AREAS.filter((a) => a !== 'All').map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="deck-price">Price ₹ / hour</label>
              <input id="deck-price" type="number" min="1" value={form.pricePerHour}
                onChange={(e) => set('pricePerHour', e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label htmlFor="deck-address">Address</label>
            <input id="deck-address" value={form.address} onChange={(e) => set('address', e.target.value)}
              placeholder="Street, landmark, Bengaluru" />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="deck-lat">Latitude</label>
              <input id="deck-lat" type="number" step="any" value={form.latitude}
                onChange={(e) => set('latitude', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="deck-lng">Longitude</label>
              <input id="deck-lng" type="number" step="any" value={form.longitude}
                onChange={(e) => set('longitude', e.target.value)} />
            </div>
          </div>
          <p className="owner-locate-row">
            <button type="button" className="btn btn-outline btn-sm" onClick={useMyLocation} disabled={locating}>
              {locating ? 'Locating…' : '◎ Use my location'}
            </button>
            <span className="hint">Pins your deck on the live street map.</span>
          </p>

          <div className="field-row">
            <div className="field">
              <label htmlFor="deck-bays">Total bays</label>
              <input id="deck-bays" type="number" min="1" value={form.totalBays}
                onChange={(e) => set('totalBays', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="deck-ev">EV bays</label>
              <input id="deck-ev" type="number" min="0" value={form.evBays}
                onChange={(e) => set('evBays', e.target.value)} />
            </div>
          </div>

          <fieldset className="field amenity-field">
            <legend>Amenities</legend>
            <div className="amenity-grid">
              {AMENITY_OPTIONS.map((a) => (
                <label key={a} className={`amenity-check${amenities.includes(a) ? ' active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={amenities.includes(a)}
                    onChange={(e) => setAmenities((prev) => (
                      e.target.checked ? [...prev, a] : prev.filter((x) => x !== a)
                    ))}
                  />
                  {a}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="field">
            <label htmlFor="deck-photo">Photo URL <span className="optional">(optional)</span></label>
            <input id="deck-photo" type="url" value={form.photoUrl} onChange={(e) => set('photoUrl', e.target.value)}
              placeholder="https://…/your-deck.jpg" />
            <p className="hint">Leave blank and Bayzo uses a {form.area} deck photo.</p>
          </div>

          <button type="submit" className="btn btn-yellow booking-cta" disabled={busy}>
            {busy ? <><span className="spinner spinner-dark" /> Submitting…</> : 'Submit deck for approval'}
          </button>
        </form>

        <aside className="owner-preview" aria-label="Deck preview">
          <div className="lot-card owner-preview-card">
            <div className="lot-art">
              <Photo
                src={form.photoUrl.trim() || deckImage({ area: form.area, name: form.name })}
                alt=""
                area={form.area}
                seed={form.name.length + 7}
                badge={<span className="area-chip">{form.area}</span>}
              />
            </div>
            <div className="lot-body">
              <div className="lot-top">
                <div>
                  <h3>{form.name.trim() || 'Your deck name'}</h3>
                  <p className="lot-addr">{form.address.trim() || 'Your address, Bengaluru'}</p>
                </div>
                <div className="price-tag">
                  <b>{formatINR(Number(form.pricePerHour) || 0)}</b>
                  <span>/hr</span>
                </div>
              </div>
              <div className="tags">
                {(amenities.length ? amenities : ['CCTV']).map((a) => <span className="tag" key={a}>{a}</span>)}
              </div>
              <p className="hint">
                {form.totalBays || 0} bays · {form.evBays || 0} EV · live preview of your listing card
              </p>
            </div>
          </div>
          <div className="owner-cta-photo">
            <Photo src={HERO_IMAGE} alt="Bengaluru streets at dusk" area="MG Road" seed={3}
              badge={<span className="photo-badge">Bengaluru drivers are already searching</span>} />
          </div>
        </aside>
      </div>
    </div>
  );
}

/* -------------------------------------------------------- owner dashboard */
export function OwnerDashboard() {
  const { user, navigate } = useApp();
  const [decks, setDecks] = useState<OwnerDeck[] | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, b] = await Promise.allSettled([api.ownerDecks(), api.ownerBookings()]);
      if (d.status === 'fulfilled') setDecks(Array.isArray(d.value) ? d.value : []);
      else {
        setDecks([]);
        setError(d.reason instanceof ApiError ? d.reason.message : 'Could not load your decks.');
      }
      if (b.status === 'fulfilled') {
        setBookings([...b.value].sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime()));
      }
    } catch {
      setDecks([]);
      setError('Could not load your owner dashboard while the server wakes.');
    }
  }, []);

  useEffect(() => {
    if (user && isOwnerRole(user.role)) void load();
  }, [user, load]);

  if (!user || !isOwnerRole(user.role)) {
    return (
      <div className="wrap section view-enter">
        <div className="empty-state">
          <h3>Owners only beyond this barrier</h3>
          <p>Log in with an owner account (demo: owner@bayzo.app / Owner@123) to see your decks, bookings and revenue.</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-yellow" onClick={() => navigate({ name: 'auth' })}>Go to login</button>
          </p>
        </div>
      </div>
    );
  }

  const totalRevenue = (decks ?? []).reduce((sum, d) => sum + (d.revenue ?? d.totalRevenue ?? 0), 0)
    || bookings.filter((b) => b.paymentStatus === 'PAID' || b.status === 'CONFIRMED')
      .reduce((sum, b) => sum + b.amount, 0);
  const liveDecks = (decks ?? []).filter((d) => ['APPROVED', 'LIVE', 'ACTIVE'].includes(deckStatus(d).toUpperCase())).length;

  return (
    <div className="wrap section view-enter">
      <div className="section-head section-head-row">
        <div>
          <p className="kicker">Owner dashboard</p>
          <h2>Your decks, {user.name.split(' ')[0]}</h2>
          <p>Occupancy, revenue and bookings across every deck you run on Bayzo.</p>
        </div>
        <span style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={() => void load()}>↻ Refresh</button>
          <button type="button" className="btn btn-yellow" onClick={() => navigate({ name: 'list-space' })}>
            + List a deck
          </button>
          <button type="button" className="btn btn-black" onClick={() => navigate({ name: 'gate' })}>
            Gate scanner
          </button>
        </span>
      </div>

      <div className="stat-grid">
        <Reveal delay={0}>
          <div className="stat-card stat-card-yellow">
            <p className="stat-label">Revenue</p>
            <p className="stat-value">{formatINR(totalRevenue)}</p>
            <p className="stat-note">from paid bookings</p>
          </div>
        </Reveal>
        <Reveal delay={100}>
          <div className="stat-card">
            <p className="stat-label">Decks</p>
            <p className="stat-value">{decks?.length ?? '—'}</p>
            <p className="stat-note">{liveDecks} live for drivers</p>
          </div>
        </Reveal>
        <Reveal delay={200}>
          <div className="stat-card">
            <p className="stat-label">Bookings</p>
            <p className="stat-value">{bookings.length}</p>
            <p className="stat-note">across your decks</p>
          </div>
        </Reveal>
        <Reveal delay={300}>
          <div className="stat-card">
            <p className="stat-label">Bays free now</p>
            <p className="stat-value">{(decks ?? []).reduce((s, d) => s + (d.availableSlots ?? 0), 0)}</p>
            <p className="stat-note">of {(decks ?? []).reduce((s, d) => s + (d.totalSlots ?? d.totalBays ?? 0), 0)} total bays</p>
          </div>
        </Reveal>
      </div>

      {decks === null ? (
        <div className="lot-grid" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div className="skeleton" key={i}><div className="skel-line" style={{ width: '60%' }} /><div className="skel-line" style={{ width: '85%' }} /></div>
          ))}
        </div>
      ) : decks.length === 0 ? (
        <div className="empty-state">
          <h3>{error ? 'Decks couldn’t load' : 'No decks yet'}</h3>
          <p>{error || 'List your first parking deck and start filling empty bays.'}</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-yellow"
              onClick={() => (error ? void load() : navigate({ name: 'list-space' }))}>
              {error ? 'Retry' : 'List your space'}
            </button>
          </p>
        </div>
      ) : (
        <div className="lot-grid">
          {decks.map((deck) => {
            const total = deck.totalSlots ?? deck.totalBays ?? 0;
            const free = deck.availableSlots ?? 0;
            const occupancy = deck.occupancy ?? (total > 0 ? Math.round(((total - free) / total) * 100) : 0);
            const status = deckStatus(deck);
            return (
              <article className="lot-card" key={deck.id}>
                <div className="lot-art">
                  <Photo src={deckImage(deck)} alt={`${deck.name} parking deck`} area={deck.area} seed={deck.id}
                    badge={<span className="area-chip">{deck.area}</span>} />
                </div>
                <div className="lot-body">
                  <div className="lot-top">
                    <div>
                      <h3>{deck.name}</h3>
                      <p className="lot-addr">{deck.address}</p>
                    </div>
                    <div className="price-tag"><b>{formatINR(deck.pricePerHour)}</b><span>/hr</span></div>
                  </div>
                  <p style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className={statusClass(status)}>{statusLabel(status)}</span>
                    <span className={`free-pill${free === 0 ? ' full' : ''}`}><i aria-hidden="true" />{free} of {total} free</span>
                  </p>
                  <div className="occupancy-row">
                    <span>Occupancy</span><b>{occupancy}%</b>
                  </div>
                  <div className="hold-track" aria-hidden="true">
                    <div className="hold-fill occupancy-fill" style={{ width: `${Math.min(100, occupancy)}%` }} />
                  </div>
                  <p className="hint">
                    Revenue {formatINR(deck.revenue ?? deck.totalRevenue ?? 0)}
                    {deck.evBays ? ` · ${deck.evBays} EV bays` : ''}
                  </p>
                  {['APPROVED', 'LIVE', 'ACTIVE'].includes(status.toUpperCase()) && (
                    <button type="button" className="btn btn-black lot-book"
                      onClick={() => navigate({ name: 'lot', id: deck.id })}>
                      View live deck
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <section className="panel" style={{ marginTop: '1.6rem' }} aria-label="Bookings at your decks">
        <h3 style={{ fontSize: '1.2rem', marginBottom: '0.6rem' }}>Recent bookings at your decks</h3>
        {bookings.length === 0 ? (
          <p style={{ color: 'var(--muted)', padding: '1rem 0' }}>
            No bookings yet. Once your deck is approved, driver bookings appear here.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Booking</th><th>Driver</th><th>Bay</th><th>Window</th><th>Amount</th><th>Status</th><th>Payment</th></tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td><span className="mono" style={{ fontWeight: 700 }}>{b.bookingCode}</span><div className="cell-sub">{b.lotName}</div></td>
                    <td>{b.userName || '—'}<div className="cell-sub">{b.vehicleNumber}</div></td>
                    <td className="mono">{b.slotCode}</td>
                    <td>{formatDateTime(b.startTime)}<div className="cell-sub">→ {formatDateTime(b.endTime)}</div></td>
                    <td className="mono">{formatINR(b.amount)}</td>
                    <td><span className={statusClass(b.status)}>{statusLabel(b.status)}</span></td>
                    <td>{b.paymentStatus
                      ? <span className={statusClass(b.paymentStatus)}>{statusLabel(b.paymentStatus)}</span>
                      : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
