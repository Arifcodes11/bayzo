import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import { LogoMark } from '../components/ui';

type Mode = 'login' | 'signup';

export default function Auth() {
  const { navigate, toast, onAuth, serverOnline } = useApp();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e?: FormEvent, override?: { email: string; password: string }) => {
    e?.preventDefault();
    setError('');
    const em = (override?.email ?? email).trim();
    const pw = override?.password ?? password;
    if (mode === 'signup' && !override && name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (pw.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = mode === 'signup' && !override
        ? await api.signup(name.trim(), em, pw, phone.trim() || undefined)
        : await api.login(em, pw);
      onAuth(res.token, res.user);
      toast(`Welcome${mode === 'signup' && !override ? ' to Bayzo' : ' back'}, ${res.user.name.split(' ')[0]}!`, 'success');
      navigate(res.user.role === 'ADMIN' ? { name: 'admin' } : { name: 'home' });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const demoLogin = (demoEmail: string, demoPassword: string) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPassword);
    void submit(undefined, { email: demoEmail, password: demoPassword });
  };

  return (
    <div className="wrap view-enter">
      <div className="auth-shell">
        <div className="auth-art">
          <div>
            <LogoMark size={54} />
            <h2>Your bay is <em>already waiting</em> somewhere in Bengaluru.</h2>
            <p>One Bayzo account for live bay maps, 5-minute holds, QR passes and booking history across every deck. Park before you arrive.</p>
          </div>
          <ul className="auth-perks">
            <li><span className="tick">✓</span> Hold any bay free for 5 minutes</li>
            <li><span className="tick">✓</span> QR pass — no paper tickets, no queues</li>
            <li><span className="tick">✓</span> Extend or cancel from your phone</li>
            <li><span className="tick">✓</span> Secured with JWT + Spring Security</li>
          </ul>
        </div>

        <div className="auth-form">
          <div className="auth-toggle" role="tablist" aria-label="Login or sign up">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>
              Log in
            </button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); }}>
              Sign up
            </button>
          </div>

          <h1>{mode === 'login' ? 'Welcome back, driver' : 'Create your account'}</h1>
          <p className="sub">
            {mode === 'login' ? 'Log in to hold bays and view your QR passes.' : 'Free forever. Your first hold is 20 seconds away.'}
            {!serverOnline && ' The Bayzo server is waking up — login will work the moment it responds.'}
          </p>

          {error && <div className="form-error" role="alert">{error}</div>}

          <form onSubmit={(e) => void submit(e)} noValidate>
            {mode === 'signup' && (
              <>
                <div className="field">
                  <label htmlFor="auth-name">Full name</label>
                  <input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Mohammed Arif" autoComplete="name" />
                </div>
                <div className="field">
                  <label htmlFor="auth-phone">Phone <span className="optional">(optional)</span></label>
                  <input id="auth-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" autoComplete="tel" />
                </div>
              </>
            )}
            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
            </div>
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>
            <button type="submit" className="btn btn-yellow auth-submit" disabled={busy}>
              {busy
                ? <><span className="spinner spinner-dark" /> {mode === 'login' ? 'Logging in…' : 'Creating account…'}</>
                : mode === 'login' ? 'Log in →' : 'Create account →'}
            </button>
          </form>

          <div className="demo-box">
            <p className="demo-title">Demo accounts — one click</p>
            <div className="demo-btns">
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => demoLogin('demo@parkpulse.app', 'Demo@123')}>
                Demo driver
              </button>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => demoLogin('admin@parkpulse.app', 'Admin@123')}>
                Demo owner
              </button>
            </div>
            <p className="demo-creds">
              demo@parkpulse.app / Demo@123 · admin@parkpulse.app / Admin@123
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
