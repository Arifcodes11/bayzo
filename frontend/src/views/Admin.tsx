import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import { AREAS } from '../data';
import { Photo } from '../components/Photo';
import { deckImage } from '../images';
import type { AdminPayment, AdminStats, Booking, DeckApplication, Lot } from '../types';
import { formatDateTime, formatINR, statusClass, statusLabel } from '../utils';
import { CountUp, Reveal } from '../components/ui';

export default function Admin({ lots, refreshLots }: { lots: Lot[]; refreshLots: () => void }) {
  const { user, navigate, toast } = useApp();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [lotForm, setLotForm] = useState({ name: '', area: 'Koramangala', address: '', pricePerHour: '50', amenities: 'CCTV, Covered' });
  const [slotForm, setSlotForm] = useState({ lotId: '', code: '', floor: 'G', type: 'CAR' });
  const [formBusy, setFormBusy] = useState(false);
  const [tab, setTab] = useState<'overview' | 'approvals' | 'payments'>('overview');
  const [applications, setApplications] = useState<DeckApplication[] | null>(null);
  const [payments, setPayments] = useState<AdminPayment[] | null>(null);
  const [tabError, setTabError] = useState('');
  const [reviewBusyId, setReviewBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, b] = await Promise.all([api.adminStats(), api.adminBookings()]);
      setStats(s);
      setBookings([...b].sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime()));
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not load owner console data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { if (user?.role === 'ADMIN') void load(); }, [user, load]);

  const loadApprovals = useCallback(async () => {
    try {
      const data = await api.deckApplications();
      setApplications(Array.isArray(data) ? data : []);
      setTabError('');
    } catch (err) {
      setApplications([]);
      setTabError(err instanceof ApiError ? err.message : 'Could not load deck applications.');
    }
  }, []);

  const loadPayments = useCallback(async () => {
    try {
      const data = await api.adminPayments();
      setPayments(Array.isArray(data) ? data : []);
      setTabError('');
    } catch (err) {
      setPayments([]);
      setTabError(err instanceof ApiError ? err.message : 'Could not load payments.');
    }
  }, []);

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    if (tab === 'approvals' && applications === null) void loadApprovals();
    if (tab === 'payments' && payments === null) void loadPayments();
  }, [tab, user, applications, payments, loadApprovals, loadPayments]);

  const review = async (app: DeckApplication, action: 'approve' | 'reject') => {
    setReviewBusyId(app.id);
    try {
      if (action === 'approve') {
        await api.approveDeck(app.id);
        toast(`“${app.name}” approved — it is now live for drivers.`, 'success');
      } else {
        await api.rejectDeck(app.id);
        toast(`“${app.name}” rejected. The owner has been notified.`, 'info');
      }
      setApplications((prev) => (prev ?? []).map((a) => (
        a.id === app.id
          ? { ...a, status: action === 'approve' ? 'APPROVED' : 'REJECTED', approvalStatus: action === 'approve' ? 'APPROVED' : 'REJECTED' }
          : a
      )));
      refreshLots();
      void load();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'That review action failed.', 'error');
    } finally {
      setReviewBusyId(null);
    }
  };

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="wrap section view-enter">
        <div className="empty-state">
          <h3>Owners only beyond this barrier</h3>
          <p>Log in with the demo owner account to see revenue, occupancy and check-ins.</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-silver" onClick={() => navigate({ name: 'auth' })}>Go to login</button>
          </p>
        </div>
      </div>
    );
  }

  const act = async (booking: Booking, action: 'checkin' | 'checkout') => {
    setBusyId(booking.id);
    try {
      if (action === 'checkin') {
        await api.checkin(booking.id);
        toast(`${booking.vehicleNumber} checked in to bay ${booking.slotCode}.`, 'success');
      } else {
        await api.checkout(booking.id);
        toast(`${booking.vehicleNumber} checked out. Bay ${booking.slotCode} is free again.`, 'success');
      }
      await load();
      refreshLots();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'That action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const submitLot = async (e: FormEvent) => {
    e.preventDefault();
    const price = Number(lotForm.pricePerHour);
    if (!lotForm.name.trim() || !lotForm.address.trim() || !(price > 0)) {
      toast('Fill the deck name, address and a valid hourly price.', 'error');
      return;
    }
    setFormBusy(true);
    try {
      const created = await api.createLot({
        name: lotForm.name.trim(),
        area: lotForm.area,
        address: lotForm.address.trim(),
        pricePerHour: price,
        amenities: lotForm.amenities.split(',').map((s) => s.trim()).filter(Boolean),
      });
      toast(`Parking deck “${created.name}” is live on Bayzo. Add bays to start taking bookings.`, 'success');
      setLotForm({ name: '', area: 'Koramangala', address: '', pricePerHour: '50', amenities: 'CCTV, Covered' });
      refreshLots();
      await load();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not create the deck.', 'error');
    } finally {
      setFormBusy(false);
    }
  };

  const submitSlot = async (e: FormEvent) => {
    e.preventDefault();
    const lotId = Number(slotForm.lotId || lots[0]?.id);
    if (!lotId || !slotForm.code.trim()) {
      toast('Pick a deck and give the bay a code like G-13.', 'error');
      return;
    }
    setFormBusy(true);
    try {
      await api.createSlot(lotId, { code: slotForm.code.trim().toUpperCase(), floor: slotForm.floor, type: slotForm.type });
      toast(`Bay ${slotForm.code.trim().toUpperCase()} added.`, 'success');
      setSlotForm((f) => ({ ...f, code: '' }));
      refreshLots();
      await load();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not add the bay.', 'error');
    } finally {
      setFormBusy(false);
    }
  };

  const occupancy = stats && stats.totalSlots > 0
    ? Math.round(((stats.totalSlots - stats.availableSlots) / stats.totalSlots) * 100)
    : 0;

  return (
    <div className="wrap section view-enter">
      <div className="section-head">
        <div>
          <p className="kicker">Owner console</p>
          <h2>Bayzo operations</h2>
          <p>Occupancy, revenue and gate control across every deck you run on Bayzo.</p>
        </div>
        <span style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-black" onClick={() => navigate({ name: 'gate' })}>Gate scanner</button>
          <button type="button" className="btn btn-outline" onClick={() => {
            void load();
            if (tab === 'approvals') void loadApprovals();
            if (tab === 'payments') void loadPayments();
          }}>↻ Refresh</button>
        </span>
      </div>

      <div className="admin-tabs" role="tablist" aria-label="Admin console sections">
        {([
          ['overview', 'Overview'],
          ['approvals', `Approvals${applications ? ` (${applications.filter((a) => ['PENDING', 'PENDING_APPROVAL'].includes((a.approvalStatus || a.status || 'PENDING').toUpperCase())).length} pending)` : ''}`],
          ['payments', 'Payments'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`admin-tab${tab === key ? ' active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'approvals' && (
        <section className="panel" aria-label="Deck applications">
          <h3 style={{ fontSize: '1.2rem', marginBottom: '0.6rem' }}>Deck applications</h3>
          {applications === null ? (
            <p role="status" style={{ color: 'var(--muted)', padding: '1rem 0' }}>Loading applications…</p>
          ) : applications.length === 0 ? (
            <p style={{ color: 'var(--muted)', padding: '1rem 0' }}>
              {tabError || 'No deck applications yet. Owner submissions land here for review.'}
            </p>
          ) : (
            <div className="approval-grid">
              {applications.map((app) => {
                const status = app.approvalStatus || app.status || 'PENDING';
                const pending = ['PENDING', 'PENDING_APPROVAL'].includes(status.toUpperCase());
                return (
                  <article className="approval-card" key={app.id}>
                    <div className="approval-photo">
                      <Photo src={deckImage(app)} alt={`${app.name} parking deck`} area={app.area} seed={app.id}
                        badge={<span className="area-chip">{app.area}</span>} />
                    </div>
                    <div className="approval-body">
                      <div className="lot-top">
                        <div>
                          <h3>{app.name}</h3>
                          <p className="lot-addr">{app.address}</p>
                        </div>
                        <span className={statusClass(status)}>{statusLabel(status)}</span>
                      </div>
                      <p className="hint">
                        {formatINR(app.pricePerHour)}/hr · {app.totalBays ?? app.totalSlots ?? '—'} bays
                        {app.evBays ? ` · ${app.evBays} EV` : ''}
                        {app.ownerName || app.ownerEmail ? ` · by ${app.ownerName || app.ownerEmail}` : ''}
                        {app.createdAt ? ` · ${formatDateTime(app.createdAt)}` : ''}
                      </p>
                      {app.amenities && app.amenities.length > 0 && (
                        <div className="tags">{app.amenities.map((a) => <span className="tag" key={a}>{a}</span>)}</div>
                      )}
                      {pending && (
                        <div className="pass-actions">
                          <button type="button" className="btn btn-silver" disabled={reviewBusyId === app.id}
                            onClick={() => void review(app, 'approve')}>
                            {reviewBusyId === app.id ? 'Working…' : 'Approve & go live'}
                          </button>
                          <button type="button" className="btn btn-outline-dark" disabled={reviewBusyId === app.id}
                            onClick={() => void review(app, 'reject')}>
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'payments' && (
        <section className="panel" aria-label="Payments">
          <h3 style={{ fontSize: '1.2rem', marginBottom: '0.6rem' }}>UPI payments</h3>
          {payments === null ? (
            <p role="status" style={{ color: 'var(--muted)', padding: '1rem 0' }}>Loading payments…</p>
          ) : payments.length === 0 ? (
            <p style={{ color: 'var(--muted)', padding: '1rem 0' }}>
              {tabError || 'No payments yet. Driver UPI payments and refunds appear here.'}
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Booking</th><th>Driver / Deck</th><th>Amount</th><th>Status</th><th>UTR</th><th>Refund</th><th>When</th></tr>
                </thead>
                <tbody>
                  {payments.map((pay, i) => {
                    const status = pay.paymentStatus || pay.status || '—';
                    return (
                      <tr key={pay.id ?? pay.bookingId ?? i}>
                        <td>
                          <span className="mono" style={{ fontWeight: 700 }}>{pay.bookingCode || (pay.bookingId ? `#${pay.bookingId}` : '—')}</span>
                          {pay.demoMode && <div className="cell-sub">Demo UPI</div>}
                        </td>
                        <td>{pay.userName || pay.userEmail || '—'}<div className="cell-sub">{pay.lotName || ''}</div></td>
                        <td className="mono">{pay.amount !== undefined ? formatINR(pay.amount) : '—'}</td>
                        <td><span className={statusClass(status)}>{statusLabel(status)}</span></td>
                        <td className="mono">{pay.utr || '—'}</td>
                        <td>
                          {pay.refundStatus
                            ? <span className={statusClass(pay.refundStatus)}>{statusLabel(pay.refundStatus)}{pay.refundAmount ? ` · ${formatINR(pay.refundAmount)}` : ''}</span>
                            : '—'}
                        </td>
                        <td>{pay.createdAt ? formatDateTime(pay.createdAt) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'overview' && (<>

      {loading && !stats ? (
        <div className="stat-grid" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <div className="skeleton" key={i} style={{ minHeight: 130 }}><div className="skel-line" style={{ width: '55%' }} /><div className="skel-line" style={{ width: '75%' }} /></div>)}
        </div>
      ) : stats ? (
        <div className="stat-grid">
          <Reveal delay={0}>
          <div className="stat-card stat-card-silver">
              <p className="stat-label">Revenue today</p>
              <p className="stat-value"><CountUp value={Math.round(stats.todayRevenue)} format={(n) => formatINR(n)} /></p>
              <p className="stat-note">{formatINR(stats.totalRevenue)} all-time</p>
            </div>
          </Reveal>
          <Reveal delay={100}>
          <div className="stat-card">
              <p className="stat-label">Active bookings</p>
              <p className="stat-value"><CountUp value={stats.activeBookings} /></p>
              <p className="stat-note">{stats.totalBookings} bookings all-time</p>
            </div>
          </Reveal>
          <Reveal delay={200}>
          <div className="stat-card">
              <p className="stat-label">Occupancy</p>
              <p className="stat-value"><CountUp value={occupancy} suffix="%" /></p>
              <p className="stat-note">{stats.availableSlots} of {stats.totalSlots} bays free</p>
            </div>
          </Reveal>
          <Reveal delay={300}>
          <div className="stat-card">
              <p className="stat-label">Drivers</p>
              <p className="stat-value"><CountUp value={stats.totalUsers} /></p>
              <p className="stat-note">across {stats.totalLots} parking decks</p>
            </div>
          </Reveal>
        </div>
      ) : null}

      <div className="admin-grid">
        <section className="panel" aria-label="All bookings">
          <h3 style={{ fontSize: '1.2rem', marginBottom: '0.6rem' }}>Gate control — recent bookings</h3>
          {bookings.length === 0 ? (
            <p style={{ color: 'var(--muted)', padding: '1.2rem 0' }}>No bookings yet. When drivers book bays, they’ll appear here for check-in.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Booking</th><th>Driver</th><th>Bay</th><th>Window</th><th>Amount</th><th>Status</th><th>Gate</th></tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td><span className="mono" style={{ fontWeight: 700 }}>{b.bookingCode}</span><div className="cell-sub">{b.lotName}</div></td>
                      <td>{b.userName || '—'}<div className="cell-sub">{b.userEmail || b.vehicleNumber}</div></td>
                      <td><span className="mono">{b.slotCode}</span><div className="cell-sub">{b.vehicleNumber}</div></td>
                      <td>{formatDateTime(b.startTime)}<div className="cell-sub">→ {formatDateTime(b.endTime)}</div></td>
                      <td className="mono">{formatINR(b.amount)}</td>
                      <td><span className={statusClass(b.status)}>{statusLabel(b.status)}</span></td>
                      <td>
                        {['CONFIRMED', 'ACTIVE', 'BOOKED'].includes(b.status) && (
                          <button type="button" className="btn btn-silver btn-sm" disabled={busyId === b.id} onClick={() => void act(b, 'checkin')}>Check in</button>
                        )}
                        {b.status === 'CHECKED_IN' && (
                          <button type="button" className="btn btn-black btn-sm" disabled={busyId === b.id} onClick={() => void act(b, 'checkout')}>Check out</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="admin-forms">
          <section className="panel" aria-label="Add parking lot">
            <h3 style={{ fontSize: '1.15rem', marginBottom: '1.1rem' }}>Add a parking deck</h3>
            <form onSubmit={(e) => void submitLot(e)}>
              <div className="field">
                <label htmlFor="lot-name">Deck name</label>
                <input id="lot-name" value={lotForm.name} onChange={(e) => setLotForm({ ...lotForm, name: e.target.value })} placeholder="Church Street Parking Tower" />
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="lot-area">Area</label>
                  <select id="lot-area" value={lotForm.area} onChange={(e) => setLotForm({ ...lotForm, area: e.target.value })}>
                    {AREAS.filter((a) => a !== 'All').map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="lot-price">₹ / hour</label>
                  <input id="lot-price" type="number" min="1" value={lotForm.pricePerHour} onChange={(e) => setLotForm({ ...lotForm, pricePerHour: e.target.value })} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="lot-address">Address</label>
                <input id="lot-address" value={lotForm.address} onChange={(e) => setLotForm({ ...lotForm, address: e.target.value })} placeholder="Church Street, Bengaluru" />
              </div>
              <div className="field">
                <label htmlFor="lot-amenities">Amenities (comma separated)</label>
                <input id="lot-amenities" value={lotForm.amenities} onChange={(e) => setLotForm({ ...lotForm, amenities: e.target.value })} />
              </div>
              <button type="submit" className="btn btn-silver" style={{ width: '100%' }} disabled={formBusy}>
                {formBusy ? 'Adding…' : 'Add parking deck'}
              </button>
            </form>
          </section>

          <section className="panel" aria-label="Add slot">
            <h3 style={{ fontSize: '1.15rem', marginBottom: '1.1rem' }}>Add a bay</h3>
            <form onSubmit={(e) => void submitSlot(e)}>
              <div className="field">
                <label htmlFor="slot-lot">Parking deck</label>
                <select id="slot-lot" value={slotForm.lotId || String(lots[0]?.id ?? '')} onChange={(e) => setSlotForm({ ...slotForm, lotId: e.target.value })}>
                  {lots.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="slot-code">Bay code</label>
                  <input id="slot-code" className="plate" value={slotForm.code} onChange={(e) => setSlotForm({ ...slotForm, code: e.target.value.toUpperCase() })} placeholder="G-13" />
                </div>
                <div className="field">
                  <label htmlFor="slot-floor">Floor</label>
                  <select id="slot-floor" value={slotForm.floor} onChange={(e) => setSlotForm({ ...slotForm, floor: e.target.value })}>
                    {['B2', 'B1', 'G', '1', '2', '3'].map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="slot-type">Bay type</label>
                <select id="slot-type" value={slotForm.type} onChange={(e) => setSlotForm({ ...slotForm, type: e.target.value })}>
                  <option value="CAR">Car</option>
                  <option value="BIKE">Bike</option>
                  <option value="EV">EV charging</option>
                </select>
              </div>
              <button type="submit" className="btn btn-outline" style={{ width: '100%' }} disabled={formBusy}>
                {formBusy ? 'Adding…' : 'Add bay'}
              </button>
            </form>
          </section>
        </div>
      </div>
      </>)}
    </div>
  );
}
