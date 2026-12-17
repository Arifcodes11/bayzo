import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import type { Booking } from '../types';
import { formatDateTime, formatINR, statusClass, statusLabel } from '../utils';

const CANCELLABLE = ['CONFIRMED', 'ACTIVE', 'BOOKED'];
const EXTENDABLE = ['CONFIRMED', 'ACTIVE', 'BOOKED', 'CHECKED_IN'];

export default function Bookings() {
  const { user, navigate, toast } = useApp();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.myBookings();
      setBookings([...data].sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your bookings.');
      setBookings([]);
    }
  }, []);

  useEffect(() => { if (user) void load(); }, [user, load]);

  if (!user) {
    return (
      <div className="wrap section view-enter">
        <div className="empty-state">
          <h3>Log in to see your QR passes</h3>
          <p>Your bookings, holds and parking passes live here once you’re signed in.</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'auth' })}>Log in / Sign up</button>
          </p>
        </div>
      </div>
    );
  }

  const act = async (booking: Booking, action: 'cancel' | 'extend') => {
    if (action === 'cancel' && !window.confirm(`Cancel booking ${booking.bookingCode} at ${booking.lotName}?`)) return;
    setBusyId(booking.id);
    try {
      if (action === 'cancel') {
        await api.cancelBooking(booking.id);
        toast(`Booking ${booking.bookingCode} cancelled.`, 'success');
      } else {
        await api.extendBooking(booking.id, 1);
        toast(`Extended ${booking.bookingCode} by 1 hour. Relax, no rush.`, 'success');
      }
      await load();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'That action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="wrap section view-enter">
      <div className="section-head">
        <div>
          <p className="kicker">My bookings</p>
          <h2>Your QR parking passes</h2>
          <p>Show the QR at entry. Extend if your meeting runs long — we’ve all been there.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'home' })}>+ Book a bay</button>
      </div>

      {bookings === null ? (
        <div className="booking-grid" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div className="skeleton" key={i}><div className="skel-line" style={{ width: '60%' }} /><div className="skel-line" style={{ width: '85%' }} /><div className="skel-line" style={{ width: '40%' }} /></div>
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="empty-state">
          <h3>{error ? 'Bookings couldn’t load' : 'No bookings yet'}</h3>
          <p>{error || 'Your first QR pass is one available bay away. Bengaluru traffic waits for no one — but your slot will.'}</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-primary" onClick={() => (error ? void load() : navigate({ name: 'home' }))}>
              {error ? 'Retry' : 'Explore parking decks'}
            </button>
          </p>
        </div>
      ) : (
        <div className="booking-grid">
          {bookings.map((b, idx) => (
            <article className="pass" key={b.id} style={{ animationDelay: `${idx * 70}ms` }}>
              <div className="pass-head">
                <div>
                  <h3>{b.lotName}</h3>
                  <p className="pass-code">{b.bookingCode}</p>
                </div>
                <span className={statusClass(b.status)}>{statusLabel(b.status)}</span>
              </div>
              <div className="pass-body">
                <div className="qr-frame" role="img" aria-label={`QR pass for booking ${b.bookingCode}`}>
                  <QRCodeSVG value={b.qrPayload || b.bookingCode} size={104} bgColor="#ffffff" fgColor="#1d1d1f" />
                </div>
                <div className="pass-details">
                  <div><span>Bay</span><b className="mono-b">{b.slotCode}</b></div>
                  <div><span>Vehicle</span><b className="mono">{b.vehicleNumber}</b></div>
                  <div><span>From</span><b>{formatDateTime(b.startTime)}</b></div>
                  <div><span>Until</span><b>{formatDateTime(b.endTime)}</b></div>
                </div>
              </div>
              <div className="pass-perforation" aria-hidden="true" />
              <div className="pass-actions">
                {EXTENDABLE.includes(b.status) && (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === b.id} onClick={() => void act(b, 'extend')}>
                    {busyId === b.id ? 'Working…' : '+ Extend 1 hr'}
                  </button>
                )}
                {CANCELLABLE.includes(b.status) && (
                  <button type="button" className="btn btn-danger btn-sm" disabled={busyId === b.id} onClick={() => void act(b, 'cancel')}>
                    Cancel
                  </button>
                )}
                <span className="pass-amount">{formatINR(b.amount)}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
