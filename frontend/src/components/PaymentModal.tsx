import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import type { Booking, PaymentInfo } from '../types';
import { formatINR } from '../utils';

/** Reconstruct a UPI intent when the booking DTO carries no intent. */
export function buildUpiIntent(booking: Booking, payment?: PaymentInfo | null): string | null {
  const intent = payment?.upiIntent || booking.upiIntent || booking.payment?.upiIntent;
  if (intent) return intent;
  const vpa = payment?.vpa || booking.vpa || booking.payment?.vpa;
  if (!vpa) return null;
  const amount = payment?.amount ?? booking.amount;
  const params = new URLSearchParams({
    pa: vpa,
    pn: 'Bayzo',
    am: amount.toFixed(2),
    cu: 'INR',
    tn: `Bayzo ${booking.bookingCode}`,
  });
  return `upi://pay?${params.toString()}`;
}

export function paymentExpiry(booking: Booking, payment?: PaymentInfo | null): number {
  const raw = payment?.expiresAt || payment?.paymentExpiresAt
    || booking.paymentExpiresAt || booking.payment?.expiresAt || booking.payment?.paymentExpiresAt;
  const parsed = raw ? new Date(raw).getTime() : NaN;
  if (Number.isFinite(parsed) && parsed > Date.now()) return parsed;
  // Contract default: a 10-minute payment window from booking creation.
  const created = new Date(booking.createdAt).getTime();
  const fromCreated = Number.isFinite(created) ? created + 10 * 60 * 1000 : NaN;
  return Number.isFinite(fromCreated) && fromCreated > Date.now()
    ? fromCreated
    : Date.now() + 10 * 60 * 1000;
}

export default function PaymentModal({
  booking,
  payment,
  onClose,
  onPaid,
}: {
  booking: Booking;
  payment?: PaymentInfo | null;
  onClose: () => void;
  onPaid: (booking: Booking) => void;
}) {
  const { toast } = useApp();
  const [utr, setUtr] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Booking | null>(null);
  const [resolved, setResolved] = useState<PaymentInfo | null>(payment ?? booking.payment ?? null);
  const [secondsLeft, setSecondsLeft] = useState(600);
  const expiryRef = useRef(paymentExpiry(booking, payment));
  const utrRef = useRef<HTMLInputElement | null>(null);

  const amount = resolved?.amount ?? booking.amount;
  const vpa = resolved?.vpa || booking.vpa || booking.payment?.vpa || '';
  const demoMode = Boolean(resolved?.demoMode ?? booking.demoMode ?? booking.payment?.demoMode);
  const intent = useMemo(() => buildUpiIntent(booking, resolved), [booking, resolved]);
  const utrValid = /^\d{12}$/.test(utr.trim());

  // If we have no intent/VPA yet (e.g. "Pay now" resume), try refetching
  // the payment, then fall back to reconstructing from whatever we have.
  useEffect(() => {
    if (intent) return;
    let cancelled = false;
    void api.paymentFor(booking.id).then((p) => {
      if (!cancelled && p) {
        setResolved((prev) => ({ ...(prev || {}), ...p }));
        expiryRef.current = paymentExpiry(booking, p);
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id]);

  useEffect(() => {
    const tick = () => setSecondsLeft(Math.max(0, Math.floor((expiryRef.current - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    utrRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const confirm = async () => {
    if (!utrValid) {
      setError('Enter the 12-digit UTR / reference number from your UPI app.');
      utrRef.current?.focus();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const confirmed = await api.confirmPayment(booking.id, utr.trim());
      const paid: Booking = {
        ...booking,
        ...confirmed,
        status: confirmed.status || 'CONFIRMED',
        paymentStatus: confirmed.paymentStatus || 'PAID',
      };
      setDone(paid);
      toast(`Paid! ${paid.bookingCode} is confirmed — your QR pass is ready.`, 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Payment confirmation failed. Check the UTR and try again.');
    } finally {
      setBusy(false);
    }
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div
      className="modal-backdrop payment-backdrop"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
    >
      <div className="payment-card" role="dialog" aria-modal="true" aria-labelledby="payment-title">
        <button type="button" className="payment-close" onClick={onClose} aria-label="Close payment">
          ×
        </button>

        {done ? (
          <div className="payment-success">
            <span className="payment-check" aria-hidden="true">✓</span>
            <h2 id="payment-title">Payment confirmed</h2>
            <p>
              <span className="status-pill status-paid"><i aria-hidden="true" />PAID</span>
            </p>
            <p>
              Booking <b className="mono">{done.bookingCode}</b> at {done.lotName}, bay {done.slotCode},
              is confirmed. Show your QR pass at the gate.
            </p>
            <button type="button" className="btn btn-silver payment-cta" onClick={() => onPaid(done)}>
              View my QR pass
            </button>
          </div>
        ) : (
          <>
            <p className="kicker">Pay with UPI</p>
            <h2 id="payment-title">Scan to pay {formatINR(amount)}</h2>
            <p className="payment-sub">
              {booking.lotName} · Bay {booking.slotCode} ·{' '}
              <span className="mono">{booking.bookingCode}</span>
            </p>

            <div className={`payment-timer${secondsLeft <= 60 ? ' is-urgent' : ''}`} role="timer"
              aria-label={`Payment window: ${mm} minutes ${ss} seconds remaining`}>
              <span>Complete payment within</span>
              <b>{mm}:{ss}</b>
            </div>
            <div className="hold-track payment-track" aria-hidden="true">
              <div className="hold-fill" style={{ width: `${Math.min(100, (secondsLeft / 600) * 100)}%` }} />
            </div>

            {demoMode && (
              <p className="payment-demo" role="note">
                Demo UPI — set UPI_VPA to go live. No real money moves in demo mode.
              </p>
            )}

            <div className="payment-qr-wrap">
              {intent ? (
                <div className="qr-frame payment-qr" role="img" aria-label={`UPI QR code to pay ${formatINR(amount)} to ${vpa || 'Bayzo'}`}>
                  <QRCodeSVG value={intent} size={196} bgColor="#ffffff" fgColor="#111111" />
                </div>
              ) : (
                <div className="payment-noqr" role="status">
                  <span className="spinner spinner-dark" aria-hidden="true" />
                  Fetching your UPI payment details…
                </div>
              )}
              {vpa && (
                <p className="payment-vpa">
                  Paying to <b className="mono">{vpa}</b>
                </p>
              )}
              {intent && (
                <a className="btn btn-outline btn-sm payment-open-app" href={intent}>
                  Open in UPI app
                </a>
              )}
            </div>

            <ol className="payment-steps">
              <li>Open <b>GPay, PhonePe or Paytm</b> and scan this QR (or tap “Open in UPI app” on your phone).</li>
              <li>Pay <b>{formatINR(amount)}</b> — the amount and Bayzo note are pre-filled.</li>
              <li>Copy the <b>12-digit UTR / reference number</b> from the success screen and paste it below.</li>
            </ol>

            {error && <div className="form-error" role="alert">{error}</div>}

            <div className="field">
              <label htmlFor="payment-utr">UTR / reference number</label>
              <input
                id="payment-utr"
                ref={utrRef}
                className="plate"
                value={utr}
                onChange={(e) => setUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="123456789012"
                inputMode="numeric"
                autoComplete="off"
                maxLength={12}
                aria-invalid={utr.length > 0 && !utrValid}
                aria-describedby="payment-utr-hint"
              />
              <p className="hint" id="payment-utr-hint">
                {utr.length === 0
                  ? 'Exactly 12 digits, shown on your UPI payment receipt.'
                  : utrValid
                    ? 'Looks good — ready to confirm.'
                    : `${utr.length}/12 digits entered.`}
              </p>
            </div>

            <button
              type="button"
              className="btn btn-silver payment-cta"
              disabled={busy || !utrValid}
              onClick={() => void confirm()}
            >
              {busy
                ? <><span className="spinner spinner-dark" /> Confirming payment…</>
                : 'I’ve paid — confirm'}
            </button>
            <button type="button" className="payment-later" onClick={onClose} disabled={busy}>
              Pay later from My Bookings
            </button>
          </>
        )}
      </div>
    </div>
  );
}
