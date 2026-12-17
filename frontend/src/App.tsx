import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, clearAuth, getStoredUser, pingHealth, storeAuth } from './api';
import { AppContext } from './context';
import { FALLBACK_LOTS } from './data';
import type { Lot, User, View } from './types';
import { LogoMark } from './components/ui';
import Home from './views/Home';
import LotDetail from './views/LotDetail';
import Auth from './views/Auth';
import Bookings from './views/Bookings';
import Admin from './views/Admin';

interface Toast { id: number; message: string; kind: 'success' | 'error' | 'info' }

function viewFromHash(): View {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash.startsWith('lot/')) {
    const id = Number(hash.slice(4));
    if (Number.isFinite(id) && id > 0) return { name: 'lot', id };
  }
  if (hash === 'auth') return { name: 'auth' };
  if (hash === 'bookings') return { name: 'bookings' };
  if (hash === 'admin') return { name: 'admin' };
  return { name: 'home' };
}

function hashFor(view: View): string {
  switch (view.name) {
    case 'lot': return `#/lot/${view.id}`;
    case 'auth': return '#/auth';
    case 'bookings': return '#/bookings';
    case 'admin': return '#/admin';
    default: return '#/';
  }
}

export default function App() {
  const [view, setView] = useState<View>(() => viewFromHash());
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [serverOnline, setServerOnline] = useState(false);
  const [waking, setWaking] = useState(true);
  const [lots, setLots] = useState<Lot[]>(FALLBACK_LOTS);
  const [lotsLive, setLotsLive] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const onlineRef = useRef(false);

  const toast = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((t) => [...t.slice(-3), { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  const navigate = useCallback((next: View) => {
    setView(next);
    const target = hashFor(next);
    if (window.location.hash !== target) window.history.pushState(null, '', target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const refreshLots = useCallback(async () => {
    try {
      const data = await api.lots();
      if (Array.isArray(data) && data.length > 0) {
        setLots(data);
        setLotsLive(true);
      }
    } catch {
      /* keep fallback / previous lots */
    }
  }, []);

  // Health check: free-tier Java server sleeps; poll every 5s until it wakes.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const check = async () => {
      const ok = await pingHealth();
      if (cancelled) return;
      if (ok) {
        if (!onlineRef.current) {
          onlineRef.current = true;
          setServerOnline(true);
          setWaking(false);
          void refreshLots();
          if (getStoredUser()) {
            api.me()
              .then((me) => { setUser(me); storeAuth(localStorage.getItem('parkpulse_token') || '', me); })
              .catch(() => { clearAuth(); setUser(null); });
          }
        }
        if (timer) clearInterval(timer);
      } else {
        setWaking(true);
      }
    };
    void check();
    timer = setInterval(() => { void check(); }, 5000);
    return () => { cancelled = true; if (timer) clearInterval(timer); };
  }, [refreshLots]);

  const onAuth = useCallback((token: string, u: User) => {
    storeAuth(token, u);
    setUser(u);
  }, []);

  const logout = useCallback(() => {
    clearAuth();
    setUser(null);
    toast('Logged out. Your bays will miss you.', 'info');
    navigate({ name: 'home' });
  }, [navigate, toast]);

  const ctx = useMemo(
    () => ({ user, serverOnline, navigate, toast, onAuth, logout }),
    [user, serverOnline, navigate, toast, onAuth, logout],
  );

  return (
    <AppContext.Provider value={ctx}>
      {waking && !serverOnline && (
        <div className="wake-banner" role="status">
          <span className="wake-dot" />
          <span>Waking up the Java server… free hosting sleeps when idle, this takes up to a minute. Explore the preview meanwhile.</span>
        </div>
      )}

      <header className="nav">
        <div className="wrap nav-inner">
          <button type="button" className="logo" onClick={() => navigate({ name: 'home' })} aria-label="ParkPulse home">
            <LogoMark />
            <span>
              <span className="logo-word">Park<em>Pulse</em></span>
              <span className="logo-sub" style={{ display: 'block' }}>Bengaluru</span>
            </span>
          </button>
          <nav className="nav-links" aria-label="Main navigation">
            <button type="button" className={`nav-link${view.name === 'home' || view.name === 'lot' ? ' active' : ''}`} onClick={() => navigate({ name: 'home' })}>
              Explore
            </button>
            <button type="button" className={`nav-link${view.name === 'bookings' ? ' active' : ''}`} onClick={() => navigate({ name: 'bookings' })}>
              My Bookings
            </button>
            {user?.role === 'ADMIN' && (
              <button type="button" className={`nav-link${view.name === 'admin' ? ' active' : ''}`} onClick={() => navigate({ name: 'admin' })}>
                Admin
              </button>
            )}
            {user ? (
              <>
                <span className="user-chip">
                  <span className="avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
                  {user.name.split(' ')[0]}
                  {user.role === 'ADMIN' && <span className="role-tag">ADMIN</span>}
                </span>
                <button type="button" className="nav-link" onClick={logout}>Logout</button>
              </>
            ) : (
              <>
                <button type="button" className={`nav-link${view.name === 'auth' ? ' active' : ''}`} onClick={() => navigate({ name: 'auth' })}>Log in</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate({ name: 'auth' })}>Sign up free</button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        {view.name === 'home' && <Home lots={lots} isLive={lotsLive} />}
        {view.name === 'lot' && <LotDetail key={view.id} id={view.id} />}
        {view.name === 'auth' && <Auth />}
        {view.name === 'bookings' && <Bookings />}
        {view.name === 'admin' && <Admin lots={lots} refreshLots={() => void refreshLots()} />}
      </main>

      <footer>
        <div className="wrap footer-inner">
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <LogoMark size={30} />
            <span><b style={{ color: 'var(--text)' }}>ParkPulse</b> — park before you arrive.</span>
          </span>
          <span>
            Built by <b style={{ color: 'var(--text)' }}>Mohammed Arif</b>, Java Backend Developer ·{' '}
            <a href="https://github.com/Arifcodes11" target="_blank" rel="noreferrer">github.com/Arifcodes11</a>
          </span>
          <span className="mono" style={{ fontSize: '0.78rem' }}>Java 17 · Spring Boot · Redis · Kafka</span>
        </div>
      </footer>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} role="status">
            <span aria-hidden="true">{t.kind === 'success' ? '✓' : t.kind === 'error' ? '⚠' : 'ℹ'}</span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
