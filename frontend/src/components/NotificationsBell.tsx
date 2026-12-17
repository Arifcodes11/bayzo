import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useApp } from '../context';
import type { AppNotification } from '../types';
import { formatDateTime } from '../utils';

export default function NotificationsBell() {
  const { user, toast } = useApp();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const data = await api.notifications();
      setItems(Array.isArray(data) ? data : []);
      setError('');
    } catch {
      // Quiet on background polls; surface only when the panel is open.
      setError('Notifications are unavailable while the server wakes.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Poll every 60s while logged in.
  useEffect(() => {
    if (!user) {
      setItems([]);
      setOpen(false);
      return;
    }
    void load();
    const t = setInterval(() => { void load(); }, 60000);
    return () => clearInterval(t);
  }, [user, load]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;

  const unread = items.filter((n) => !n.read).length;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void load(true);
  };

  const markRead = async (n: AppNotification) => {
    if (n.read) return;
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    try {
      await api.markNotificationRead(n.id);
    } catch {
      toast('Could not mark that notification as read.', 'error');
      void load();
    }
  };

  const markAll = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    try {
      await api.markAllNotificationsRead();
    } catch {
      toast('Could not mark all notifications as read.', 'error');
      void load();
    }
  };

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className="theme-toggle notif-bell"
        onClick={toggle}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        title="Notifications"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9z" />
          <path d="M10 20a2.2 2.2 0 0 0 4 0" />
        </svg>
        {unread > 0 && <span className="notif-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="notif-panel" role="menu" aria-label="Notifications">
          <div className="notif-head">
            <b>Notifications</b>
            {unread > 0 && (
              <button type="button" className="notif-markall" onClick={() => void markAll()}>
                Mark all read
              </button>
            )}
          </div>
          {loading && items.length === 0 ? (
            <p className="notif-empty" role="status">Loading…</p>
          ) : items.length === 0 ? (
            <p className="notif-empty">{error || 'All quiet. Booking and payment updates will land here.'}</p>
          ) : (
            <ul className="notif-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={`notif-item${n.read ? '' : ' is-unread'}`}
                    onClick={() => void markRead(n)}
                  >
                    <span className="notif-dot" aria-hidden="true" />
                    <span className="notif-text">
                      <b>{n.title}</b>
                      <span>{n.body}</span>
                      <small>{formatDateTime(n.createdAt)}{n.type ? ` · ${n.type.replace(/_/g, ' ')}` : ''}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
