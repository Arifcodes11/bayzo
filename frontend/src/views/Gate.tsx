import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import type { GateScanResult } from '../types';
import { formatINR, statusClass, statusLabel } from '../utils';

/* Minimal BarcodeDetector typings (not in TS DOM lib yet). */
interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorInstance {
  detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>;
}
interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

function barcodeDetectorCtor(): BarcodeDetectorCtor | null {
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return typeof ctor === 'function' ? ctor : null;
}

interface ScanRecord extends GateScanResult {
  scannedAt: string;
  ok: boolean;
}

export default function Gate() {
  const { user, navigate, toast } = useApp();
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanRecord | null>(null);
  const [recent, setRecent] = useState<ScanRecord[]>([]);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const scanningRef = useRef(false);
  const lastScanRef = useRef<{ value: string; at: number }>({ value: '', at: 0 });
  const busyRef = useRef(false);

  const allowed = user && (user.role === 'ADMIN' || user.role === 'OWNER');
  const detectorSupported = typeof window !== 'undefined' && barcodeDetectorCtor() !== null
    && typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const stopCamera = useCallback(() => {
    scanningRef.current = false;
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }, []);

  // Always release the camera when leaving the page.
  useEffect(() => stopCamera, [stopCamera]);

  const scan = useCallback(async (payload: string) => {
    const value = payload.trim();
    if (!value || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await api.gateScan(value);
      const record: ScanRecord = { ...res, scannedAt: new Date().toISOString(), ok: true };
      setResult(record);
      setRecent((prev) => [record, ...prev].slice(0, 8));
      toast(res.message || `${res.bookingCode} — ${statusLabel(res.action || res.status || 'scanned')}`, 'success');
      setManual('');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Scan failed. Try the booking code instead.';
      const record: ScanRecord = {
        bookingCode: value.length > 24 ? `${value.slice(0, 24)}…` : value,
        status: 'REJECTED',
        action: 'REJECTED',
        message,
        scannedAt: new Date().toISOString(),
        ok: false,
      };
      setResult(record);
      setRecent((prev) => [record, ...prev].slice(0, 8));
      toast(message, 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [toast]);

  const startCamera = async () => {
    setCameraError('');
    const Ctor = barcodeDetectorCtor();
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera QR scanning is not supported in this browser — use manual entry below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOn(true);
      // Wait a tick for the <video> to mount.
      await new Promise((r) => setTimeout(r, 60));
      const video = videoRef.current;
      if (!video) { stopCamera(); return; }
      video.srcObject = stream;
      await video.play();

      let formats = ['qr_code'];
      try {
        const supported = await Ctor.getSupportedFormats?.();
        if (supported && supported.length > 0) {
          formats = supported.includes('qr_code') ? ['qr_code'] : supported;
        }
      } catch { /* keep qr_code */ }
      const detector = new Ctor({ formats });
      scanningRef.current = true;

      const loop = async () => {
        if (!scanningRef.current || !videoRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const codes = await detector.detect(videoRef.current);
            const value = codes[0]?.rawValue?.trim();
            if (value) {
              const now = Date.now();
              // Debounce: ignore the same code re-read within 4 seconds.
              if (value !== lastScanRef.current.value || now - lastScanRef.current.at > 4000) {
                lastScanRef.current = { value, at: now };
                void scan(value);
              }
            }
          }
        } catch { /* frame not ready — keep scanning */ }
        if (scanningRef.current) {
          rafRef.current = requestAnimationFrame(() => { void loop(); });
        }
      };
      void loop();
    } catch {
      stopCamera();
      setCameraError('Camera permission was denied or no camera was found — use manual entry below.');
    }
  };

  if (!allowed) {
    return (
      <div className="wrap section view-enter">
        <div className="empty-state">
          <h3>Gate staff only</h3>
          <p>Log in with an owner or admin account to scan driver QR passes at entry and exit.</p>
          <p style={{ marginTop: '1.3rem' }}>
            <button type="button" className="btn btn-yellow" onClick={() => navigate({ name: 'auth' })}>Go to login</button>
          </p>
        </div>
      </div>
    );
  }

  const action = (result?.action || result?.status || '').toUpperCase();
  const isCheckIn = action.includes('CHECK') && action.includes('IN');
  const isCheckOut = action.includes('CHECK') && action.includes('OUT');

  return (
    <div className="wrap section view-enter">
      <div className="section-head">
        <p className="kicker">Gate scanner</p>
        <h2>Scan. Verify. Wave them in.</h2>
        <p>Point the camera at the driver&rsquo;s QR pass, or type the booking code. Bayzo checks payment, bay and overstay automatically.</p>
      </div>

      <div className="gate-layout">
        <section className="panel gate-panel" aria-label="QR scanner">
          {cameraOn ? (
            <>
              <div className="gate-video-wrap">
                <video ref={videoRef} className="gate-video" playsInline muted aria-label="Camera preview for QR scanning" />
                <span className="gate-reticle" aria-hidden="true" />
              </div>
              <p className="hint" role="status">Scanning… hold the QR pass inside the frame.</p>
              <button type="button" className="btn btn-black" onClick={stopCamera}>Stop camera</button>
            </>
          ) : (
            <>
              <div className="gate-placeholder" aria-hidden="true">
                <span className="gate-placeholder-qr">▦</span>
              </div>
              {detectorSupported ? (
                <button type="button" className="btn btn-yellow booking-cta" onClick={() => void startCamera()}>
                  Start camera scanner
                </button>
              ) : (
                <p className="hint" role="status">
                  Camera QR scanning (BarcodeDetector) isn&rsquo;t available in this browser — manual entry works everywhere.
                </p>
              )}
              {cameraError && <p className="error-text" role="alert">{cameraError}</p>}
            </>
          )}

          <form
            className="gate-manual"
            onSubmit={(e) => {
              e.preventDefault();
              void scan(manual);
            }}
          >
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="gate-manual">Manual entry — QR payload or booking code</label>
              <input
                id="gate-manual"
                className="plate"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder="e.g. BYZ-XXXXXX"
                autoComplete="off"
              />
            </div>
            <button type="submit" className="btn btn-black" disabled={busy || !manual.trim()}>
              {busy ? 'Checking…' : 'Verify pass'}
            </button>
          </form>
        </section>

        <div className="gate-side">
          {result ? (
            <section className={`panel gate-result${result.ok ? '' : ' is-rejected'}`} aria-live="polite" aria-label="Scan result">
              <p className="gate-action">
                <span className={`gate-action-badge${result.ok ? '' : ' is-rejected'}`}>
                  {result.ok
                    ? isCheckIn ? '✓ CHECK-IN' : isCheckOut ? '✓ CHECK-OUT' : `✓ ${statusLabel(action || 'VERIFIED')}`
                    : '✕ NOT VALID'}
                </span>
                {result.status && <span className={statusClass(result.status)}>{statusLabel(result.status)}</span>}
              </p>
              <h3 className="mono">{result.bookingCode}</h3>
              {result.message && <p className="gate-message">{result.message}</p>}
              <div className="pass-details gate-details">
                {result.driverName && <div><span>Driver</span><b>{result.driverName}</b></div>}
                {result.vehicleNumber && <div><span>Vehicle</span><b className="mono">{result.vehicleNumber}</b></div>}
                {result.lotName && <div><span>Deck</span><b>{result.lotName}</b></div>}
                {result.slotCode && <div><span>Bay</span><b>{result.slotCode}</b></div>}
              </div>
              {typeof result.overstayFee === 'number' && result.overstayFee > 0 && (
                <p className="gate-overstay" role="alert">
                  Overstay fee due: <b>{formatINR(result.overstayFee)}</b> — collect before exit.
                </p>
              )}
            </section>
          ) : (
            <section className="panel gate-result gate-result-empty">
              <h3>No scan yet</h3>
              <p>Scan results — driver, vehicle, bay and any overstay fee — appear here.</p>
            </section>
          )}

          {recent.length > 0 && (
            <section className="panel" aria-label="Recent scans">
              <h3 style={{ fontSize: '1.1rem', marginBottom: '.7rem' }}>Recent scans</h3>
              <ul className="gate-recent">
                {recent.map((r, i) => (
                  <li key={`${r.scannedAt}-${i}`}>
                    <span className={r.ok ? 'gate-recent-ok' : 'gate-recent-bad'} aria-hidden="true">
                      {r.ok ? '✓' : '✕'}
                    </span>
                    <span>
                      <b className="mono">{r.bookingCode}</b>
                      <small>
                        {statusLabel(r.action || r.status || '')}
                        {r.slotCode ? ` · Bay ${r.slotCode}` : ''}
                        {r.vehicleNumber ? ` · ${r.vehicleNumber}` : ''}
                        {' · '}{new Date(r.scannedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                      </small>
                    </span>
                    {typeof r.overstayFee === 'number' && r.overstayFee > 0 && (
                      <b className="gate-recent-fee">{formatINR(r.overstayFee)}</b>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
