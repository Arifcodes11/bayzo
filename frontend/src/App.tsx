import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, clearAuth, getStoredUser, pingHealth, storeAuth } from './api';
import { AppContext } from './context';
import { FALLBACK_LOTS } from './data';
import { scrollToSection } from './hooks';
import type { Lot, User, View } from './types';
import AiAssistant from './components/AiAssistant';
import InstallButton from './components/InstallButton';
import NotificationsBell from './components/NotificationsBell';
import { LogoMark, LogoWord } from './components/ui';
import Home from './views/Home';
import LotDetail from './views/LotDetail';
import Auth from './views/Auth';
import Bookings from './views/Bookings';
import Admin from './views/Admin';
import Gate from './views/Gate';
import { ListSpace, OwnerDashboard } from './views/Owner';

interface Toast { id: number; message: string; kind: 'success' | 'error' | 'info' }

type Theme = 'light' | 'dark';

function initialTheme(): Theme {
  // The inline script in index.html already resolved saved/OS preference.
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function viewFromHash(): View {
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash.startsWith('lot/')) {
    const id = Number(hash.slice(4));
    if (Number.isFinite(id) && id > 0) return { name: 'lot', id };
  }
  if (hash === 'auth') return { name: 'auth' };
  if (hash === 'bookings') return { name: 'bookings' };
  if (hash === 'admin') return { name: 'admin' };
  if (hash === 'list-space') return { name: 'list-space' };
  if (hash === 'owner') return { name: 'owner' };
  if (hash === 'gate') return { name: 'gate' };
  return { name: 'home' };
}

function hashFor(view: View): string {
  switch (view.name) {
    case 'lot': return `#/lot/${view.id}`;
    case 'auth': return '#/auth';
    case 'bookings': return '#/bookings';
    case 'admin': return '#/admin';
    case 'list-space': return '#/list-space';
    case 'owner': return '#/owner';
    case 'gate': return '#/gate';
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
  const [theme, setTheme] = useState<Theme>(() => initialTheme());

  // Theme toggle. NOTE: the previous implementation performed DOM +
  // localStorage side effects *inside* the setTheme updater function.
  // React may invoke updater functions more than once, or during a
  // render it later discards/replays — so `data-theme`/localStorage
  // could end up flipped while the committed state was not (or vice
  // versa). The next click then recomputed the same target theme and
  // appeared to do nothing ("toggle stops responding after first use").
  // Fix: compute the next theme from current state, keep the updater
  // pure, and sync the DOM in an effect keyed on the committed theme,
  // so state, `data-theme` and localStorage can never desync.
  const themeAnimTimer = useRef<number | undefined>(undefined);
  const toggleTheme = useCallback(() => {
    const root = document.documentElement;
    root.classList.add('theme-anim');
    window.clearTimeout(themeAnimTimer.current);
    themeAnimTimer.current = window.setTimeout(() => root.classList.remove('theme-anim'), 420);
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const themeMounted = useRef(false);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#FFC700');
    // Only persist an explicit toggle, not the OS-derived first paint.
    if (!themeMounted.current) { themeMounted.current = true; return; }
    try { localStorage.setItem('parkpulse_theme', theme); } catch { /* ignore */ }
  }, [theme]);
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

  /** Nav/footer section links: scroll on home, or go home first then scroll. */
  const goSection = useCallback((id: string) => {
    if (view.name === 'home') {
      scrollToSection(id);
      return;
    }
    setView({ name: 'home' });
    if (window.location.hash !== '#/') window.history.pushState(null, '', '#/');
    window.setTimeout(() => scrollToSection(id), 90);
  }, [view.name]);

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

  const isAdmin = user?.role === 'ADMIN';
  const isOwner = user?.role === 'OWNER';

  return (
    <AppContext.Provider value={ctx}>
      {waking && !serverOnline && (
        <div className="wake-banner" role="status">
          <span className="wake-dot" />
          <span>Waking up the Bayzo server… free hosting sleeps when idle, this takes up to a minute. Explore the preview meanwhile.</span>
        </div>
      )}

      <header className="nav">
        <div className="wrap nav-inner">
          <button type="button" className="logo" onClick={() => navigate({ name: 'home' })} aria-label="Bayzo home">
            <LogoMark size={38} />
            <LogoWord />
          </button>

          <nav className="nav-links" aria-label="Main navigation">
            <button type="button" className="nav-link" onClick={() => goSection('find-parking')}>Find parking</button>
            <button type="button" className="nav-link" onClick={() => goSection('areas')}>Areas</button>
            <button type="button" className="nav-link" onClick={() => goSection('how-it-works')}>How it works</button>
            <button type="button" className={`nav-link${view.name === 'list-space' ? ' active' : ''}`}
              onClick={() => navigate(user ? { name: 'list-space' } : { name: 'auth' })}>
              List your space
            </button>
            {user && (
              <button type="button" className={`nav-link${view.name === 'bookings' ? ' active' : ''}`} onClick={() => navigate({ name: 'bookings' })}>
                My bookings
              </button>
            )}
            {isOwner && (
              <button type="button" className={`nav-link${view.name === 'owner' ? ' active' : ''}`} onClick={() => navigate({ name: 'owner' })}>
                Owner dashboard
              </button>
            )}
            {(isOwner || isAdmin) && (
              <button type="button" className={`nav-link${view.name === 'gate' ? ' active' : ''}`} onClick={() => navigate({ name: 'gate' })}>
                Gate scanner
              </button>
            )}
            {isAdmin && (
              <button type="button" className={`nav-link${view.name === 'admin' ? ' active' : ''}`} onClick={() => navigate({ name: 'admin' })}>
                Admin console
              </button>
            )}
          </nav>

          <div className="nav-actions">
            <span className="city-pill">
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 21.5s-7.2-5.8-7.2-11.3a7.2 7.2 0 1 1 14.4 0C19.2 15.7 12 21.5 12 21.5z" fill="#FFC700" />
                <circle cx="12" cy="10.2" r="2.9" fill="#111111" />
              </svg>
              Bengaluru
            </span>
            <InstallButton className="btn btn-yellow btn-sm nav-install" />
            {user && <NotificationsBell />}
            {user ? (
              <>
                <span className="user-pill" title={user.email}>
                  <span className="avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
                  {user.name.split(' ')[0]}
                  {isAdmin && <span className="role-tag">ADMIN</span>}
                  {isOwner && <span className="role-tag">OWNER</span>}
                </span>
                <button type="button" className="nav-link nav-logout" onClick={logout}>Log out</button>
              </>
            ) : (
              <>
                <button type="button" className={`nav-link${view.name === 'auth' ? ' active' : ''}`} onClick={() => navigate({ name: 'auth' })}>Log in</button>
                <button type="button" className="btn btn-yellow btn-sm nav-signup" onClick={() => navigate({ name: 'auth' })}>Sign up</button>
              </>
            )}
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              aria-pressed={theme === 'dark'}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              <svg className="icon-moon" width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" />
              </svg>
              <svg className="icon-sun" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="4.2" />
                <path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <main key={view.name + (view.name === 'lot' ? `-${view.id}` : '')}>
        {view.name === 'home' && <Home lots={lots} isLive={lotsLive} />}
        {view.name === 'lot' && <LotDetail key={view.id} id={view.id} />}
        {view.name === 'auth' && <Auth />}
        {view.name === 'bookings' && <Bookings />}
        {view.name === 'admin' && <Admin lots={lots} refreshLots={() => void refreshLots()} />}
        {view.name === 'list-space' && <ListSpace />}
        {view.name === 'owner' && <OwnerDashboard />}
        {view.name === 'gate' && <Gate />}
      </main>

      <footer>
        <div className="wrap">
          <div className="footer-grid">
            <div className="footer-brand">
              <span className="footer-logo">
                <LogoMark size={38} />
                <LogoWord />
              </span>
              <p>Park before you arrive. Parking reservations for Bengaluru.</p>
            </div>
            <div className="footer-col">
              <h4>Explore</h4>
              <ul>
                <li><button type="button" onClick={() => goSection('find-parking')}>Find parking</button></li>
                <li><button type="button" onClick={() => goSection('areas')}>Areas</button></li>
                <li><button type="button" onClick={() => goSection('how-it-works')}>How it works</button></li>
              </ul>
            </div>
            <div className="footer-col">
              <h4>Account</h4>
              <ul>
                {user ? (
                  <>
                    <li><button type="button" onClick={() => navigate({ name: 'bookings' })}>My bookings</button></li>
                    <li><button type="button" onClick={logout}>Log out</button></li>
                  </>
                ) : (
                  <>
                    <li><button type="button" onClick={() => navigate({ name: 'auth' })}>Log in</button></li>
                    <li><button type="button" onClick={() => navigate({ name: 'auth' })}>Sign up</button></li>
                    <li><button type="button" onClick={() => navigate({ name: 'bookings' })}>My bookings</button></li>
                  </>
                )}
              </ul>
            </div>
            <div className="footer-col">
              <h4>Business</h4>
              <ul>
                <li><button type="button" onClick={() => navigate(user ? { name: 'list-space' } : { name: 'auth' })}>List your space</button></li>
                <li>
                  <button type="button" onClick={() => navigate(isAdmin ? { name: 'admin' } : isOwner ? { name: 'owner' } : { name: 'auth' })}>
                    {isAdmin ? 'Admin console' : 'Owner dashboard'}
                  </button>
                </li>
                {(isOwner || isAdmin) && (
                  <li><button type="button" onClick={() => navigate({ name: 'gate' })}>Gate scanner</button></li>
                )}
                <li><InstallButton className="footer-install" /></li>
                <li>
                  <a href="https://github.com/Arifcodes11/parkpulse" target="_blank" rel="noreferrer">Source on GitHub</a>
                </li>
              </ul>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© 2026 Bayzo · Bengaluru, India</span>
            <span>
              Built by <b>Mohammed Arif</b> ·{' '}
              <a href="https://github.com/Arifcodes11/parkpulse" target="_blank" rel="noreferrer">github.com/Arifcodes11/parkpulse</a>
            </span>
          </div>
        </div>
      </footer>

      <AiAssistant lots={lots} />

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
