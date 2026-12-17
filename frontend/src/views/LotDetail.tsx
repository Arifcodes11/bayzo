import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import { FALLBACK_LOTS, fallbackLotDetail } from '../data';
import type { Hold, LotDetail as LotDetailType, Slot } from '../types';
import { formatINR } from '../utils';
import { BikeIcon, BoltIcon, CarIcon, ClockIcon, PinIcon, Stars } from '../components/ui';

function SlotIcon({ slot }: { slot: Slot }) {
  if (slot.status === 'OCCUPIED') return <CarIcon />;
  if (slot.type === 'EV') return <BoltIcon color={slot.status === 'AVAILABLE' ? '#e08a00' : '#9a9aa2'} />;
  if (slot.type === 'BIKE') return <BikeIcon color={slot.status === 'AVAILABLE' ? '#12957a' : '#9a9aa2'} />;
  return <CarIcon color={slot.status === 'AVAILABLE' ? '#12957a' : '#9a9aa2'} />;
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

  const onSlotClick = async (slot: Slot) => {
    if (slot.status !== 'AVAILABLE') return;
    if (!user) {
      toast('Log in to hold this bay — it takes 20 seconds.', 'info');
      navigate({ name: 'auth' });
      return;
    }
    if (!isLive || !serverOnline) {
      toast('The Java server is still waking up. Booking opens the moment it responds.', 'info');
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
      const booking = await api.createBooking(selected.id, plate, start.toISOString(), end.toISOString());
      toast(`Booked! ${booking.bookingCode} — your QR pass is ready in My Bookings.`, 'success');
      setHold(null);
      setSelected(null);
      navigate({ name: 'bookings' });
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
          <h3>That parking deck doesn’t exist</h3>
          <p>It may have been removed, or the server is still waking up.</p>
          <p style={{ marginTop: '1.2rem' }}><button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'home' })}>Back to explore</button></p>
        </div>
      </div>
    );
  }

  const total = lot.pricePerHour * duration;
  const mm = String(Math.floor(holdSeconds / 60)).padStart(2, '0');
  const ss = String(holdSeconds % 60).padStart(2, '0');

  return (
    <div className="wrap section view-enter" style={{ paddingTop: '1.4rem' }}>
      <button type="button" className="back-btn" onClick={() => navigate({ name: 'home' })}>← All parking decks</button>
      <div className="detail-head">
        <div>
          <p className="lot-area">{lot.area} · {isLive ? 'Live slot map' : 'Preview map — server waking'}</p>
          <h1>{lot.name}</h1>
          <p className="lot-addr" style={{ marginTop: '0.5rem' }}><PinIcon />{lot.address}</p>
          <div className="lot-meta" style={{ marginBottom: 0 }}>
            <span><Stars rating={lot.rating} /> <b className="mono">{lot.rating.toFixed(1)}</b></span>
            <span style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}><ClockIcon />{lot.openHours}</span>
            <span className="mono" style={{ color: 'var(--accent)' }}>{lot.availableSlots} of {lot.totalSlots} free</span>
          </div>
          <div className="tags" style={{ marginTop: '0.9rem', marginBottom: 0 }}>
            {lot.amenities.map((a) => <span className="tag" key={a}>{a}</span>)}
          </div>
        </div>
        <div className="price-tag">
          <b>{formatINR(lot.pricePerHour)}</b>
          <span>per hour</span>
        </div>
      </div>

      <div className="detail-layout">
        <section className="panel" aria-label="Live slot map">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <h2>Choose your bay</h2>
            <span className="refresh-note"><span className="live-dot" /> auto-refreshes every 15s</span>
          </div>
          <div className="legend" aria-label="Slot status legend">
            <span><i className="lg-available" />Available</span>
            <span><i className="lg-held" />Held</span>
            <span><i className="lg-booked" />Booked</span>
            <span><i className="lg-occupied" />Occupied</span>
            <span><i className="lg-maintenance" />Maintenance</span>
          </div>
          {floors.map(([floor, slots]) => (
            <div className="floor-block" key={floor}>
              <p className="floor-label">Floor <b>{floor}</b> · {slots.filter((s) => s.status === 'AVAILABLE').length} free</p>
              <div className="slot-grid">
                {slots.map((slot) => {
                  const isMine = hold?.slotId === slot.id;
                  const status = isMine ? 'HELD' : slot.status;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      className={`slot slot-${status.toLowerCase()}${selected?.id === slot.id ? ' slot-selected' : ''}`}
                      onClick={() => void onSlotClick(slot)}
                      disabled={status !== 'AVAILABLE' || holding}
                      aria-label={`Bay ${slot.code}, ${slot.type}, ${status.toLowerCase()}${status === 'AVAILABLE' ? '. Click to hold for 5 minutes.' : ''}`}
                      aria-pressed={selected?.id === slot.id}
                    >
                      <span className="slot-icon"><SlotIcon slot={{ ...slot, status }} /></span>
                      <span className="slot-code">{slot.code}</span>
                      <span className="slot-type">{slot.type}{isMine ? ' · YOURS' : ''}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        <aside className="panel booking-panel" aria-label="Booking panel">
          <h3 style={{ fontSize: '1.25rem', marginBottom: '1.1rem' }}>Your booking</h3>
          {hold && selected ? (
            <div className="hold-box" role="timer" aria-label={`Bay held, ${mm} minutes ${ss} seconds remaining`}>
              <div className="hold-title">
                <span>Bay <span className="mono" style={{ color: 'var(--amber-ink)' }}>{selected.code}</span> held for you</span>
                <span className="hold-timer">{mm}:{ss}</span>
              </div>
              <div className="hold-track"><div className="hold-fill" style={{ width: `${(holdSeconds / 300) * 100}%` }} /></div>
              <p style={{ fontSize: '0.83rem', color: 'var(--secondary)', marginTop: '0.6rem' }}>Redis is guarding this bay. Confirm before the timer ends.</p>
            </div>
          ) : (
            <p className="selected-slot-note">
              <span aria-hidden="true" style={{ background: 'var(--mint)', color: '#ffffff', fontFamily: 'var(--font-display)', fontWeight: 700, width: 26, height: 26, borderRadius: 7, display: 'grid', placeItems: 'center', flex: 'none' }}>P</span>
              {user ? 'Tap any available bay on the map to hold it for 5 minutes.' : 'Log in, then tap an available bay to hold it for 5 minutes.'}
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
              <label htmlFor="book-date">Date</label>
              <input id="book-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="book-time">Start time</label>
              <input id="book-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label id="duration-label">Duration</label>
            <div className="stepper" role="group" aria-labelledby="duration-label">
              <button type="button" onClick={() => setDuration((d) => Math.max(1, d - 1))} aria-label="Decrease duration">−</button>
              <span className="stepper-val">{duration} hr{duration > 1 ? 's' : ''}</span>
              <button type="button" onClick={() => setDuration((d) => Math.min(24, d + 1))} aria-label="Increase duration">+</button>
            </div>
          </div>

          <div className="price-lines">
            <div><span>{formatINR(lot.pricePerHour)} × {duration} hour{duration > 1 ? 's' : ''}</span><span className="mono">{formatINR(total)}</span></div>
            <div><span>Slot hold</span><span className="mono" style={{ color: 'var(--accent)' }}>FREE</span></div>
            <div className="total"><span>Total to pay at exit</span><b>{formatINR(total)}</b></div>
          </div>

          {user ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={!hold || confirming}
              onClick={() => void confirmBooking()}
            >
              {confirming ? <><span className="spinner" /> Confirming…</> : hold ? `Confirm booking · ${formatINR(total)}` : 'Hold a bay to continue'}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={() => navigate({ name: 'auth' })}>
              Log in to book this bay
            </button>
          )}
          <p style={{ fontSize: '0.8rem', color: 'var(--slate)', marginTop: '0.9rem', textAlign: 'center' }}>
            Free cancellation up to 30 minutes before start time.
          </p>
        </aside>
      </div>
    </div>
  );
}
