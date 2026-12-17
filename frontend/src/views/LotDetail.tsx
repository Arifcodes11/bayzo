import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import { FALLBACK_LOTS, fallbackLotDetail, lotCoords } from '../data';
import PaymentModal from '../components/PaymentModal';
import { Photo } from '../components/Photo';
import { deckImage } from '../images';
import type { Booking, DemandForecast, Hold, LotDetail as LotDetailType, PaymentInfo, Slot } from '../types';
import { formatINR } from '../utils';
import {
  BikeIcon, BoltIcon, CarIcon, ClockIcon, ErrorBoundary, PinIcon, Stars, ThreeLoading,
} from '../components/ui';

// 3D deck view (parallel-owned module; lazily loaded, 2D fallback below).
const Deck3D = lazy(() => import('../three/Deck3D'));
const RealMap = lazy(() => import('../components/RealMap'));

function hourLabel(hour: number | string): string {
  const h = typeof hour === 'number' ? hour : Number.parseInt(String(hour), 10);
  if (!Number.isFinite(h)) return String(hour);
  const hh = ((h % 24) + 24) % 24;
  const suffix = hh >= 12 ? 'PM' : 'AM';
  const twelve = hh % 12 === 0 ? 12 : hh % 12;
  return `${twelve} ${suffix}`;
}

function DemandPanel({ lotId, pricePerHour }: { lotId: number; pricePerHour: number }) {
  const { serverOnline } = useApp();
  const [demand, setDemand] = useState<DemandForecast | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.aiDemand(lotId)
      .then((d) => { if (!cancelled) { setDemand(d); setFailed(false); } })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [lotId, serverOnline]);

  if (!demand || !Array.isArray(demand.forecast) || demand.forecast.length === 0) {
    // AI degrades to a quiet note — booking is unaffected, layout holds.
    return (
      <section className="panel demand-panel" aria-label="AI demand forecast">
        <p className="kicker">Bayzo AI</p>
        <h2>Next 12 hours at this deck</h2>
        <p className="demand-hint" role="status">
          {failed
            ? 'Demand forecast is unavailable while the server wakes — live bay counts above are still accurate.'
            : 'Forecasting how busy this deck will be…'}
        </p>
      </section>
    );
  }
  const points = demand.forecast.slice(0, 12);
  const max = Math.max(...points.map((pt) => pt.demandScore), 1);
  const multiplier = demand.suggestedPriceMultiplier;
  return (
    <section className="panel demand-panel" aria-label="AI demand forecast">
      <div className="demand-head">
        <div>
          <p className="kicker">Bayzo AI</p>
          <h2>Next 12 hours at this deck</h2>
        </div>
        {demand.bestHour !== undefined && (
          <span className="free-pill free-pill-lg"><i aria-hidden="true" />Quietest around {hourLabel(demand.bestHour)}</span>
        )}
      </div>
      <div className="demand-bars" role="img"
        aria-label={`Demand forecast: peak around ${demand.peakHour !== undefined ? hourLabel(demand.peakHour) : 'later'}, quietest around ${demand.bestHour !== undefined ? hourLabel(demand.bestHour) : 'soon'}`}>
        {points.map((pt, i) => {
          const pct = Math.max(6, Math.round((pt.demandScore / max) * 100));
          const label = pt.label || (pct >= 75 ? 'Busy' : pct >= 45 ? 'Moderate' : 'Quiet');
          const busy = /busy|peak|high/i.test(label);
          const quiet = /quiet|low/i.test(label);
          return (
            <div className="demand-bar-col" key={`${pt.hour}-${i}`}
              title={`${hourLabel(pt.hour)} — ${label}${pt.expectedFreeBays !== undefined ? `, ~${pt.expectedFreeBays} bays free` : ''}`}>
              <span className={`demand-label${busy ? ' is-busy' : quiet ? ' is-quiet' : ''}`}>{label}</span>
              <span className="demand-track">
                <span className={`demand-fill${busy ? ' is-busy' : quiet ? ' is-quiet' : ''}`} style={{ height: `${pct}%` }} />
              </span>
              <span className="demand-hour">{hourLabel(pt.hour)}</span>
              {pt.expectedFreeBays !== undefined && (
                <span className="demand-free">~{pt.expectedFreeBays} free</span>
              )}
            </div>
          );
        })}
      </div>
      <p className="demand-hint">
        {demand.peakHour !== undefined && <>Peak demand around <b>{hourLabel(demand.peakHour)}</b>. </>}
        {demand.bestHour !== undefined && <>Best time to arrive: <b>{hourLabel(demand.bestHour)}</b>. </>}
        {typeof multiplier === 'number' && multiplier !== 1 && (
          multiplier > 1
            ? <>Prices may rise toward <b>{formatINR(Math.round(pricePerHour * multiplier))}/hr</b> at peak — booking now locks {formatINR(pricePerHour)}/hr.</>
            : <>Off-peak pricing could dip toward <b>{formatINR(Math.round(pricePerHour * multiplier))}/hr</b>.</>
        )}
      </p>
    </section>
  );
}

function SlotIcon({ slot, mine }: { slot: Slot; mine: boolean }) {
  if (slot.status === 'OCCUPIED') return <CarIcon color="#d95f4b" />;
  if (slot.type === 'EV') return <BoltIcon color={mine ? '#ffc700' : slot.status === 'AVAILABLE' ? '#ffc700' : '#8a887e'} />;
  if (slot.type === 'BIKE') return <BikeIcon color={mine ? '#ffffff' : slot.status === 'AVAILABLE' ? '#128a43' : '#8a887e'} />;
  return <CarIcon color={mine ? '#ffc700' : slot.status === 'AVAILABLE' ? '#128a43' : slot.status === 'HELD' ? '#111111' : '#8a887e'} />;
}

function floorLabel(floor: string): string {
  if (floor === 'G') return 'Ground floor';
  if (floor === 'B1') return 'Basement 1';
  if (floor === 'B2') return 'Basement 2';
  return `Level ${floor}`;
}

function defaultDateTime() {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:00`,
  };
}

export default function LotDetail({ id }: { id: number }) {
  const { user, navigate, toast, serverOnline } = useApp();
  const [lot, setLot] = useState<LotDetailType | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const [holdSeconds, setHoldSeconds] = useState(0);
  const [holding, setHolding] = useState(false);
  const [vehicle, setVehicle] = useState('');
  const [vehicleError, setVehicleError] = useState('');
  const defaults = useMemo(defaultDateTime, []);
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [duration, setDuration] = useState(2);
  const [confirming, setConfirming] = useState(false);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [deckUnavailable, setDeckUnavailable] = useState(false);
  const [floorPick, setFloorPick] = useState<string | null>(null);
  const [paymentBooking, setPaymentBooking] = useState<Booking | null>(null);
  const [paymentInfo, setPaymentInfo] = useState<PaymentInfo | null>(null);
  const holdRef = useRef<Hold | null>(null);
  holdRef.current = hold;

  const load = useCallback(async () => {
    try {
      const data = await api.lot(id);
      setLot(data);
      setIsLive(true);
    } catch {
      const fallback = FALLBACK_LOTS.find((l) => l.id === id);
      if (fallback) {
        setLot((prev) => prev ?? fallbackLotDetail(fallback));
        setIsLive(false);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  // Auto-refresh the live slot map every 15s
  useEffect(() => {
    const t = setInterval(() => { void load(); }, 15000);
    return () => clearInterval(t);
  }, [load]);

  // Hold countdown
  useEffect(() => {
    if (!hold) { setHoldSeconds(0); return; }
    const tick = () => {
      const secs = Math.max(0, Math.floor((new Date(hold.expiresAt).getTime() - Date.now()) / 1000));
      setHoldSeconds(secs);
      if (secs === 0) {
        setHold(null);
        setSelected(null);
        toast('Your 5-minute hold expired. Pick a bay again to re-hold it.', 'info');
        void load();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [hold, load, toast]);

  const floors = useMemo(() => {
    if (!lot) return [] as [string, Slot[]][];
    const map = new Map<string, Slot[]>();
    lot.slots.forEach((s) => {
      const arr = map.get(s.floor) || [];
      arr.push(s);
      map.set(s.floor, arr);
    });
    const order = ['B2', 'B1', 'G', '1', '2', '3'];
    return [...map.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }, [lot]);

  const activeFloor = floors.some(([f]) => f === floorPick)
    ? (floorPick as string)
    : floors.some(([f]) => f === 'G')
      ? 'G'
      : floors[0]?.[0] ?? 'G';
  const floorSlots = floors.find(([f]) => f === activeFloor)?.[1] ?? [];
  const floorFree = floorSlots.filter((s) => s.status === 'AVAILABLE').length;

  const onDeckUnavailable = useCallback(() => {
    setDeckUnavailable(true);
    setViewMode('2d');
  }, []);

  const onSlotClick = async (slot: Slot) => {
    if (slot.status !== 'AVAILABLE') return;
    if (!user) {
      toast('Log in to hold this bay — it takes 20 seconds.', 'info');
      navigate({ name: 'auth' });
      return;
    }
    if (!isLive || !serverOnline) {
      toast('The Bayzo server is still waking up. Booking opens the moment it responds.', 'info');
      return;
    }
    setHolding(true);
    try {
      const h = await api.hold(slot.id);
      setHold(h);
      setSelected(slot);
      toast(`Bay ${slot.code} is yours for 5 minutes. Confirm before the timer runs out.`, 'success');
      void load();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not hold that bay.', 'error');
      void load();
    } finally {
      setHolding(false);
    }
  };

  const confirmBooking = async () => {
    if (!selected || !hold || !lot) return;
    const plate = vehicle.trim().toUpperCase();
    if (!/^[A-Z]{2}[-\s]?\d{1,2}[-\s]?[A-Z]{1,3}[-\s]?\d{1,4}$/.test(plate)) {
      setVehicleError('Enter a valid plate, e.g. KA-05-MN-4321');
      return;
    }
    setVehicleError('');
    const start = new Date(`${date}T${time}:00`);
    if (Number.isNaN(start.getTime())) {
      toast('Pick a valid date and start time.', 'error');
      return;
    }
    const end = new Date(start.getTime() + duration * 60 * 60 * 1000);
    setConfirming(true);
    try {
      const { booking, payment } = await api.createBooking(selected.id, plate, start.toISOString(), end.toISOString());
      setHold(null);
      setSelected(null);
      void load();
      const needsPayment = booking.status === 'PENDING_PAYMENT'
        || booking.paymentStatus === 'PENDING'
        || Boolean(payment?.upiIntent);
      if (needsPayment) {
        toast(`Bay reserved — ${booking.bookingCode}. Complete UPI payment to confirm.`, 'info');
        setPaymentInfo(payment ?? booking.payment ?? null);
        setPaymentBooking(booking);
      } else {
        toast(`Booked! ${booking.bookingCode} — your QR pass is ready in My Bookings.`, 'success');
        navigate({ name: 'bookings' });
      }
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Booking failed. Please try again.', 'error');
      void load();
    } finally {
      setConfirming(false);
    }
  };

  if (loading && !lot) {
    return (
      <div className="wrap section view-enter" aria-busy="true">
        <div className="skeleton"><div className="skel-line" style={{ width: '45%' }} /><div className="skel-line" style={{ width: '70%' }} /><div className="skel-line" style={{ width: '55%' }} /></div>
      </div>
    );
  }

  if (!lot) {
    return (
      <div className="wrap section view-enter">
        <div className="empty-state">
          <h3>That parking deck doesn&rsquo;t exist</h3>
          <p>It may have been removed, or the server is still waking up.</p>
          <p style={{ marginTop: '1.2rem' }}>
            <button type="button" className="btn btn-black" onClick={() => navigate({ name: 'home' })}>Back to explore</button>
          </p>
        </div>
      </div>
    );
  }

  const total = lot.pricePerHour * duration;
  const mm = String(Math.floor(holdSeconds / 60)).padStart(2, '0');
  const ss = String(holdSeconds % 60).padStart(2, '0');

  return (
    <div className="wrap section view-enter lot-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <button type="button" onClick={() => navigate({ name: 'home' })}>Bengaluru</button>
        <span aria-hidden="true">/</span>
        <button type="button" onClick={() => navigate({ name: 'home' })}>{lot.area}</button>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{lot.name}</span>
      </nav>

      <div className="detail-head">
        <div className="detail-art">
          <Photo src={deckImage(lot)} alt={`${lot.name} parking deck in ${lot.area}`}
            area={lot.area} seed={lot.id} eager
            badge={<span className="area-chip">{lot.area}</span>} />
        </div>
        <div className="detail-info">
          <span className={`free-pill free-pill-lg${lot.availableSlots === 0 ? ' full' : ''}`}>
            <i aria-hidden="true" />
            {lot.availableSlots} of {lot.totalSlots} bays free
          </span>
          <h1>{lot.name}</h1>
          <p className="lot-addr"><PinIcon />{lot.address}</p>
          <p className="detail-open"><ClockIcon /> Open {lot.openHours}</p>
          <div className="tags">
            {lot.amenities.map((a) => <span className="tag" key={a}>{a}</span>)}
          </div>
          <p className="detail-rating">
            <Stars rating={lot.rating} /> <b>{lot.rating.toFixed(1)}</b>
            <span aria-hidden="true">·</span>
            <b className="detail-price">{formatINR(lot.pricePerHour)}</b> per hour
          </p>
          {(() => {
            const coords = lotCoords(lot);
            return coords ? (
              <p className="detail-directions">
                <a
                  className="btn btn-outline btn-sm"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${coords.latitude},${coords.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  ◎ Get directions
                </a>
                <span className="hint mono">{coords.latitude.toFixed(4)}, {coords.longitude.toFixed(4)}</span>
              </p>
            ) : null;
          })()}
        </div>
      </div>

      <div className="detail-map-row">
        <section className="panel detail-map-panel" aria-label={`Street map for ${lot.name}`}>
          <div className="demand-head">
            <div>
              <p className="kicker">Find the entrance</p>
              <h2>{lot.area} on the map</h2>
            </div>
            {(() => {
              const coords = lotCoords(lot);
              return coords ? (
                <a className="btn btn-black btn-sm"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${coords.latitude},${coords.longitude}`}
                  target="_blank" rel="noreferrer">
                  Get directions →
                </a>
              ) : null;
            })()}
          </div>
          <ErrorBoundary fallback={<div className="real-map-fallback" role="status"><p>Street map unavailable — use Get directions above.</p></div>}>
            <Suspense fallback={<div className="real-map-loading real-map-suspense" role="status">Loading street map…</div>}>
              <RealMap lots={[lot]} single className="real-map-mini"
                ariaLabel={`Street map showing ${lot.name}, ${lot.address}`} />
            </Suspense>
          </ErrorBoundary>
        </section>
        <DemandPanel lotId={lot.id} pricePerHour={lot.pricePerHour} />
      </div>

      <div className="detail-layout">
        <section className="panel floor-panel" aria-label="Live bay map">
          <div className="floor-head">
            <div>
              <h2>{floorLabel(activeFloor)}</h2>
              <p className="refresh-note">
                <span className="live-dot" />
                {isLive ? 'Live map · auto-refreshes every 15s' : 'Preview map — server waking'} · {floorFree} free on this floor
              </p>
            </div>
            <div className="view-toggle" role="group" aria-label="Map view">
              <button
                type="button"
                className={viewMode === '2d' ? 'active' : ''}
                onClick={() => setViewMode('2d')}
                aria-pressed={viewMode === '2d'}
              >
                2D
              </button>
              <button
                type="button"
                className={viewMode === '3d' ? 'active' : ''}
                onClick={() => setViewMode('3d')}
                disabled={deckUnavailable}
                aria-pressed={viewMode === '3d'}
                title={deckUnavailable ? '3D is unavailable on this device' : '3D view'}
              >
                3D
              </button>
            </div>
          </div>

          {floors.length > 1 && (
            <div className="floor-tabs" role="group" aria-label="Choose a floor">
              {floors.map(([floor, slots]) => (
                <button
                  key={floor}
                  type="button"
                  className={`floor-tab${floor === activeFloor ? ' active' : ''}`}
                  onClick={() => setFloorPick(floor)}
                  aria-pressed={floor === activeFloor}
                >
                  {floorLabel(floor)}
                  <small>{slots.filter((s) => s.status === 'AVAILABLE').length} free</small>
                </button>
              ))}
            </div>
          )}

          <div className="legend" aria-label="Bay status legend">
            <span><i className="lg-available" />Free</span>
            <span><i className="lg-held" />Held</span>
            <span><i className="lg-booked" />Booked</span>
            <span><i className="lg-yours" />Your pick</span>
            <span><i className="lg-occupied" />Occupied</span>
            <span><i className="lg-maintenance" />Maintenance</span>
          </div>

          {deckUnavailable && (
            <p className="deck-note" role="status">3D isn&rsquo;t available on this device — showing the 2D bay map instead.</p>
          )}

          {viewMode === '3d' && !deckUnavailable ? (
            <div className="deck-3d">
              <ErrorBoundary onError={onDeckUnavailable} fallback={<ThreeLoading label="Loading 3D bay map…" />}>
                <Suspense fallback={<ThreeLoading label="Loading 3D bay map…" />}>
                  <Deck3D
                    slots={floorSlots}
                    selectedId={selected?.id ?? null}
                    onSelectSlot={(slot: Slot) => void onSlotClick(slot)}
                    onUnavailable={onDeckUnavailable}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          ) : (
            <div className="bay-map-2d">
              <p className="entrance-label" aria-hidden="true">Entrance ↓</p>
              <div className="slot-grid">
                {floorSlots.map((slot) => {
                  const isMine = hold?.slotId === slot.id;
                  const status = isMine ? 'HELD' : slot.status;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      className={`slot slot-${status.toLowerCase()}${isMine || selected?.id === slot.id ? ' slot-yours' : ''}`}
                      onClick={() => void onSlotClick(slot)}
                      disabled={status !== 'AVAILABLE' || holding}
                      aria-label={`Bay ${slot.code}, ${slot.type}, ${isMine ? 'held for you' : status.toLowerCase()}${status === 'AVAILABLE' ? '. Click to hold for 5 minutes.' : ''}`}
                      aria-pressed={selected?.id === slot.id}
                    >
                      {(slot.type === 'EV' || slot.type === 'BIKE') && (
                        <span className="slot-badge">{slot.type}</span>
                      )}
                      <span className="slot-icon"><SlotIcon slot={{ ...slot, status }} mine={isMine} /></span>
                      <span className="slot-code">{slot.code}</span>
                      <span className="slot-type">{isMine ? 'YOUR PICK' : slot.type}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <aside className="panel booking-panel" aria-label="Booking panel">
          <h3>Your booking</h3>
          {hold && selected ? (
            <div className="hold-box" role="timer" aria-label={`Bay held, ${mm} minutes ${ss} seconds remaining`}>
              <div className="hold-title">
                <span>Bay <b className="hold-code">{selected.code}</b> held for you</span>
                <span className="hold-timer">{mm}:{ss}</span>
              </div>
              <div className="hold-track"><div className="hold-fill" style={{ width: `${(holdSeconds / 300) * 100}%` }} /></div>
              <p className="hold-note">This bay is guarded for you. Confirm before the timer ends.</p>
            </div>
          ) : (
            <p className="selected-slot-note">
              <span className="note-pin" aria-hidden="true">P</span>
              {user ? 'Tap any free bay on the map to hold it for 5 minutes.' : 'Log in, then tap a free bay to hold it for 5 minutes.'}
            </p>
          )}

          <div className="field">
            <label htmlFor="vehicle">Vehicle number</label>
            <input
              id="vehicle"
              className="plate"
              value={vehicle}
              onChange={(e) => setVehicle(e.target.value.toUpperCase())}
              placeholder="KA-05-MN-4321"
              autoComplete="off"
              maxLength={15}
            />
            {vehicleError ? <p className="error-text">{vehicleError}</p> : <p className="hint">Printed on your QR pass for entry verification.</p>}
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="book-date">Arriving date</label>
              <input id="book-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="book-time">Arriving time</label>
              <input id="book-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label id="duration-label">Duration</label>
            <div className="duration-row">
              <div className="duration-pills" role="group" aria-labelledby="duration-label">
                {[1, 2, 3, 4].map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    className={`duration-pill${duration === hrs ? ' active' : ''}`}
                    onClick={() => setDuration(hrs)}
                    aria-pressed={duration === hrs}
                  >
                    {hrs} hr{hrs > 1 ? 's' : ''}
                  </button>
                ))}
              </div>
              <div className="stepper" role="group" aria-label="Adjust duration in hours">
                <button type="button" onClick={() => setDuration((d) => Math.max(1, d - 1))} aria-label="Decrease duration">−</button>
                <span className="stepper-val">{duration} hr{duration > 1 ? 's' : ''}</span>
                <button type="button" onClick={() => setDuration((d) => Math.min(24, d + 1))} aria-label="Increase duration">+</button>
              </div>
            </div>
          </div>

          <div className="price-lines">
            <div><span>{formatINR(lot.pricePerHour)} × {duration} hour{duration > 1 ? 's' : ''}</span><span>{formatINR(total)}</span></div>
            <div><span>Bay hold</span><span className="price-free">FREE</span></div>
            <div className="total"><span>Total · pay by UPI</span><b>{formatINR(total)}</b></div>
          </div>

          {user ? (
            <button
              type="button"
              className="btn btn-yellow booking-cta"
              disabled={!hold || confirming}
              onClick={() => void confirmBooking()}
            >
              {confirming
                ? <><span className="spinner spinner-dark" /> Confirming…</>
                : hold ? 'Confirm & pay by UPI' : 'Hold a bay to continue'}
            </button>
          ) : (
            <button type="button" className="btn btn-yellow booking-cta" onClick={() => navigate({ name: 'auth' })}>
              Log in to book this bay
            </button>
          )}
          <p className="cancel-note">Free cancellation until your arrival time · paid bookings are refunded to UPI.</p>
        </aside>
      </div>

      {paymentBooking && (
        <PaymentModal
          booking={paymentBooking}
          payment={paymentInfo}
          onClose={() => {
            setPaymentBooking(null);
            navigate({ name: 'bookings' });
          }}
          onPaid={() => {
            setPaymentBooking(null);
            navigate({ name: 'bookings' });
          }}
        />
      )}
    </div>
  );
}
