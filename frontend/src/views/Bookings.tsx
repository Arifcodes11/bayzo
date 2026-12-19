import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import type { Booking } from '../types';
import { formatDateTime, formatINR, statusClass } from '../utils';
import PaymentModal from '../components/PaymentModal';
import { ConfirmDialog } from '../components/ui';

const CANCELLABLE = ['CONFIRMED', 'ACTIVE', 'BOOKED', 'PENDING_PAYMENT'];
const EXTENDABLE = ['CONFIRMED', 'ACTIVE', 'BOOKED', 'CHECKED_IN'];
const READY = ['CONFIRMED', 'ACTIVE', 'BOOKED'];

function statusPill(status: string): { label: string; cls: string } {
  switch (status) {
    case 'PENDING_PAYMENT':
      return { label: 'Payment pending', cls: 'status-pending_payment' };
    case 'CONFIRMED':
    case 'ACTIVE':
    case 'BOOKED':
      return { label: 'Booking confirmed', cls: 'status-confirmed' };
    case 'CHECKED_IN':
      return { label: 'Checked in', cls: 'status-checked_in' };
    case 'CANCELLED':
      return { label: 'Cancelled', cls: 'status-cancelled' };
    case 'COMPLETED':
    case 'CHECKED_OUT':
      return { label: 'Completed', cls: 'status-completed' };
    default:
      return { label: status.replace(/_/g, ' '), cls: '' };
  }
}

export default function Bookings() {
  const { user, navigate, toast } = useApp();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [pendingCancel, setPendingCancel] = useState<Booking | null>(null);
  const [paying, setPaying] = useState<Booking | null>(null);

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
          <p>Your bookings, holds and parking passes live here once you&rsquo;re signed in.</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-silver" onClick={() => navigate({ name: 'auth' })}>Log in / Sign up</button>
          </p>
        </div>
      </div>
    );
  }

  const act = async (booking: Booking, action: 'cancel' | 'extend') => {
    setBusyId(booking.id);
    try {
      if (action === 'cancel') {
        const cancelled = await api.cancelBooking(booking.id);
        const refund = cancelled?.refundStatus || cancelled?.payment?.refundStatus;
        const refundAmount = cancelled?.refundAmount ?? cancelled?.payment?.refundAmount;
        toast(
          refund
            ? `Booking ${booking.bookingCode} cancelled. Refund ${refund.replace(/_/g, ' ').toLowerCase()}${refundAmount ? ` — ${formatINR(refundAmount)} to your UPI` : ''}.`
            : `Booking ${booking.bookingCode} cancelled.`,
          'success',
        );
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

  const hasReady = bookings?.some((b) => READY.includes(b.status) || b.status === 'CHECKED_IN');

  return (
    <div className="wrap section view-enter">
      <div className="section-head section-head-row">
        <div>
          <p className="kicker">My bookings</p>
          <h2>{hasReady ? 'Your bay is ready' : 'Your QR parking passes'}</h2>
          <p>Show the QR at entry. Extend if your meeting runs long — we&rsquo;ve all been there.</p>
        </div>
        <button type="button" className="btn btn-black" onClick={() => navigate({ name: 'home' })}>+ Book a bay</button>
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
          <p>{error || 'Your first QR pass is one free bay away. Bengaluru traffic waits for no one — but your bay will.'}</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-silver" onClick={() => (error ? void load() : navigate({ name: 'home' }))}>
              {error ? 'Retry' : 'Explore parking decks'}
            </button>
          </p>
        </div>
      ) : (
        <div className="booking-grid">
          {bookings.map((b, idx) => {
            const pill = statusPill(b.status);
            const dimmed = b.status === 'CANCELLED' || b.status === 'COMPLETED' || b.status === 'CHECKED_OUT';
            return (
              <article className={`pass${dimmed ? ' pass-dimmed' : ''}`} key={b.id} style={{ animationDelay: `${idx * 70}ms` }}>
                <div className="pass-status-row">
                  <span className={`${statusClass(b.status)} ${pill.cls}`}>
                    <i aria-hidden="true" />
                    {pill.label}
                  </span>
                  {READY.includes(b.status) && <span className="pass-ready-note">Your bay is ready</span>}
                </div>
                {(b.paymentStatus || b.status === 'PENDING_PAYMENT' || b.refundStatus || b.payment?.refundStatus) && (
                  <div className="pass-payment-row">
                    {(b.paymentStatus || b.status === 'PENDING_PAYMENT') && (
                      <span className={`${statusClass(b.paymentStatus || 'PENDING')} payment-chip`}>
                        {b.paymentStatus === 'PAID' ? '✓ PAID' : (b.paymentStatus || 'PENDING').replace(/_/g, ' ')}
                      </span>
                    )}
                    {(b.refundStatus || b.payment?.refundStatus) && (
                      <span className={`${statusClass(b.refundStatus || b.payment?.refundStatus || '')} payment-chip`}>
                        Refund {(b.refundStatus || b.payment?.refundStatus || '').replace(/_/g, ' ')}
                        {(b.refundAmount ?? b.payment?.refundAmount)
                          ? ` · ${formatINR(b.refundAmount ?? b.payment?.refundAmount ?? 0)}`
                          : ''}
                      </span>
                    )}
                  </div>
                )}
                <div className="pass-head">
                  <div>
                    <h3>{b.lotName}</h3>
                    <p className="pass-bay">Bay {b.slotCode}</p>
                  </div>
                  <div className="pass-total">
                    <span>Total</span>
                    <b>{formatINR(b.amount)}</b>
                  </div>
                </div>
                <div className="pass-body">
                  <div className="qr-frame" role="img" aria-label={`QR pass for booking ${b.bookingCode}`}>
                    <QRCodeSVG value={b.qrPayload || b.bookingCode} size={148} bgColor="#ffffff" fgColor="#111111" />
                  </div>
                  <p className="pass-code">{b.bookingCode}</p>
                  {b.status === 'PENDING_PAYMENT' && (
                    <p className="pass-pending-note">Complete UPI payment to activate this QR pass.</p>
                  )}
                  <div className="pass-perforation" aria-hidden="true" />
                  <div className="pass-details">
                    <div><span>Vehicle</span><b className="mono">{b.vehicleNumber}</b></div>
                    <div><span>Bay</span><b className="pass-bay-code">{b.slotCode}</b></div>
                    <div><span>From</span><b>{formatDateTime(b.startTime)}</b></div>
                    <div><span>Until</span><b>{formatDateTime(b.endTime)}</b></div>
                  </div>
                  {(b.status === 'PENDING_PAYMENT' || EXTENDABLE.includes(b.status) || CANCELLABLE.includes(b.status)) && (
                    <div className="pass-actions">
                      {b.status === 'PENDING_PAYMENT' && (
                        <button type="button" className="btn btn-silver" onClick={() => setPaying(b)}>
                          Pay now · {formatINR(b.amount)}
                        </button>
                      )}
                      {EXTENDABLE.includes(b.status) && (
                        <button type="button" className="btn btn-silver" disabled={busyId === b.id} onClick={() => void act(b, 'extend')}>
                          {busyId === b.id ? 'Working…' : 'Extend time'}
                        </button>
                      )}
                      {CANCELLABLE.includes(b.status) && (
                        <button type="button" className="btn btn-outline-dark" disabled={busyId === b.id} onClick={() => setPendingCancel(b)}>
                          Cancel
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {paying && (
        <PaymentModal
          booking={paying}
          payment={paying.payment ?? null}
          onClose={() => setPaying(null)}
          onPaid={() => {
            setPaying(null);
            void load();
          }}
        />
      )}

      {pendingCancel && (
        <ConfirmDialog
          danger
          title="Cancel this booking?"
          message={`Booking ${pendingCancel.bookingCode} at ${pendingCancel.lotName} (bay ${pendingCancel.slotCode}) will be cancelled and the bay released for other drivers.${pendingCancel.paymentStatus === 'PAID' ? ' Your payment will be refunded to your UPI.' : ''} This can't be undone.`}
          confirmLabel="Yes, cancel booking"
          cancelLabel="Keep my bay"
          busy={busyId === pendingCancel.id}
          onCancel={() => setPendingCancel(null)}
          onConfirm={() => {
            const booking = pendingCancel;
            void act(booking, 'cancel').finally(() => setPendingCancel(null));
          }}
        />
      )}
    </div>
  );
}
