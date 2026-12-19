import { useEffect, useRef, useState } from 'react';

/** True once the element scrolls into view (fires once). */
export function useInView<T extends HTMLElement>(threshold = 0.18) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold, rootMargin: '0px 0px -8% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);

  return { ref, inView };
}

/** Smooth-scroll to a home-page section by id (instant under reduced motion). */
export function scrollToSection(id: string): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  return true;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Eased count-up that starts when `active` becomes true. */
export function useCountUp(target: number, active: boolean, duration = 1500): number {
  const [value, setValue] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    if (!active) return;
    if (prefersReducedMotion() || target === fromRef.current) {
      fromRef.current = target;
      setValue(target);
      return;
    }
    let raf = 0;
    const from = fromRef.current;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(2, -10 * p); // easeOutExpo
      const next = p === 1 ? target : Math.round(from + (target - from) * eased);
      fromRef.current = next;
      setValue(next);
      if (p < 1) raf = requestAnimationFrame(tick);
      else { fromRef.current = target; setValue(target); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active, duration]);

  return value;
}

/* ------------------------------------------------------------------ */
/* Scroll scenes: one rAF loop drives every pinned/parallax scene on   */
/* the home page. Each [data-scene] element gets a smoothed --p       */
/* custom property (0..1); CSS does all visual work with transforms   */
/* and opacity only. Modes:                                            */
/*   exit     — 0 at rest, 1 once scrolled ~3/4 of its height past    */
/*   enter    — 0 below fold, 1 when mostly entered                   */
/*   traverse — 0 entering bottom, 1 leaving top (long scenes)         */
/* [data-glide] tracks also get --shift (px of horizontal overflow).   */
/* [data-step-scene] toggles .is-active on [data-step]/[data-phone].   */
/* ------------------------------------------------------------------ */
export function useScrollScenes<T extends HTMLElement>() {
  const rootRef = useRef<T | null>(null);
  const progressRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const scenes = Array.from(root.querySelectorAll<HTMLElement>('[data-scene]'));
    if (scenes.length === 0) return;

    const reduced = prefersReducedMotion();
    const current = new Map<HTMLElement, number>();
    const target = new Map<HTMLElement, number>();
    let raf = 0;
    let running = false;

    const measure = () => {
      const vh = window.innerHeight || 1;
      for (const el of scenes) {
        const rect = el.getBoundingClientRect();
        const mode = el.dataset.sceneMode || 'traverse';
        let p: number;
        if (mode === 'pin') p = -rect.top / Math.max(1, rect.height - vh);
        else if (mode === 'exit') p = -rect.top / Math.max(1, rect.height * 0.72);
        else if (mode === 'enter') p = (vh - rect.top) / (vh * 0.88);
        else p = (vh - rect.top) / (vh + rect.height);
        target.set(el, Math.min(1, Math.max(0, p)));
        const glide = el.querySelector<HTMLElement>('[data-glide]');
        if (glide) {
          const shift = Math.max(0, glide.scrollWidth - (glide.parentElement?.clientWidth ?? el.clientWidth));
          glide.style.setProperty('--shift', `${shift}px`);
        }
      }
    };

    const apply = (el: HTMLElement, p: number) => {
      el.style.setProperty('--p', p.toFixed(4));
      el.dataset.chapter = String(Math.min(2, Math.floor(p * 3)));
      const name = el.dataset.scene;
      if (name) progressRef.current[name] = p;
      if (el.hasAttribute('data-stack-scene')) {
        const cards = Array.from(el.querySelectorAll<HTMLElement>('[data-stack-card]'));
        cards.forEach((card, i) => {
          const next = cards[i + 1];
          let cover = 0;
          if (next) {
            const r = card.getBoundingClientRect();
            const nr = next.getBoundingClientRect();
            cover = Math.min(1, Math.max(0, (r.bottom - nr.top) / Math.max(1, r.height)));
          }
          card.style.setProperty('--cover', cover.toFixed(4));
        });
      }
      if (el.hasAttribute('data-step-scene')) {
        const steps = el.querySelectorAll('[data-step]');
        const active = Math.min(steps.length - 1, Math.floor(p * steps.length));
        steps.forEach((s, i) => s.classList.toggle('is-active', i === active));
        el.querySelectorAll('[data-phone]').forEach((s, i) =>
          s.classList.toggle('is-active', i === active));
      }
    };

    const tick = () => {
      let settled = true;
      for (const el of scenes) {
        const t = target.get(el) ?? 0;
        const c = current.get(el) ?? t;
        const next = reduced ? t : c + (t - c) * 0.085;
        const done = Math.abs(t - next) < 0.0006;
        const value = done ? t : next;
        if (!done) settled = false;
        current.set(el, value);
        apply(el, value);
      }
      if (settled) { running = false; return; }
      raf = requestAnimationFrame(tick);
    };

    const kick = () => {
      measure();
      if (!running) { running = true; raf = requestAnimationFrame(tick); }
    };

    measure();
    for (const el of scenes) {
      const t = target.get(el) ?? 0;
      current.set(el, reduced ? t : Math.min(t, 0));
      apply(el, current.get(el) ?? 0);
    }
    kick();
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', kick);
    };
  }, []);

  return { rootRef, progressRef };
}

/** Lerped mouse tilt: writes --mx/--my (-1..1) on the root for 3D parallax. */
export function useMouseTilt<T extends HTMLElement>(rootRef: { current: T | null }) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || prefersReducedMotion()) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, running = false;
    const tick = () => {
      cx += (tx - cx) * 0.07;
      cy += (ty - cy) * 0.07;
      root.style.setProperty('--mx', cx.toFixed(4));
      root.style.setProperty('--my', cy.toFixed(4));
      if (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) {
        raf = requestAnimationFrame(tick);
      } else running = false;
    };
    const kick = () => { if (!running) { running = true; raf = requestAnimationFrame(tick); } };
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth) * 2 - 1;
      ty = (e.clientY / window.innerHeight) * 2 - 1;
      kick();
    };
    const onLeave = () => { tx = 0; ty = 0; kick(); };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, [rootRef]);
}

/* Car journey: 4 photoreal angles crossfade/transform across sections.
   Writes --a0..--a3 (angle opacities) and pose vars on the root. */
export function useCarJourney<T extends HTMLElement>(rootRef: { current: T | null }) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduced = prefersReducedMotion();
    let raf = 0, running = false;
    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
    const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
    const top = (id: string) => {
      const el = document.getElementById(id);
      return el ? el.getBoundingClientRect().top + window.scrollY : Number.MAX_SAFE_INTEGER;
    };
    // pose: [angle 0=front 1=side 2=rear 3=top, x vw, y vh, scale, opacity]
    const measure = () => {
      const vh = window.innerHeight, y = window.scrollY;
      const heroEnd = Math.max(1, top('areas') - vh);
      const keys: [number, number[]][] = [
        [0, [0, 0, 0, 1, 1]],
        [heroEnd * 0.5, [1, -4, 1, 1.04, 1]],
        [heroEnd, [2, 3, 0, 1.08, 1]],
        [top('areas') + vh * 0.7, [1, 27, 20, 0.54, 0.92]],
        [top('find-parking') + vh * 0.4, [2, -28, 22, 0.52, 0.92]],
        [top('explore-3d') + vh * 0.4, [3, 28, 18, 0.5, 0.85]],
        [top('how-it-works') + vh * 0.5, [3, -27, 20, 0.54, 0.9]],
        [top('list-your-space') + vh * 0.3, [2, 10, 8, 0.86, 0.97]],
        [top('list-your-space') + vh * 1.8, [2, 16, 4, 0.9, 0.97]],
      ];
      let pose = keys[keys.length - 1][1];
      if (y <= keys[0][0]) pose = keys[0][1];
      else for (let i = 1; i < keys.length; i++) {
        if (y <= keys[i][0]) {
          const [y0, a] = keys[i - 1], [y1, b] = keys[i];
          const t = smooth((y - y0) / Math.max(1, y1 - y0));
          pose = a.map((v, j) => v + (b[j] - v) * t);
          break;
        }
      }
      const [angle, x, yy, s, o] = reduced ? [0, 0, 0, 1, 1] : pose;
      for (let i = 0; i < 4; i++) {
        root.style.setProperty(`--a${i}`, clamp01(1 - Math.abs(angle - i)).toFixed(3));
      }
      root.style.setProperty('--film-x', `${x.toFixed(2)}vw`);
      root.style.setProperty('--film-y', `${yy.toFixed(2)}vh`);
      root.style.setProperty('--film-s', s.toFixed(3));
      root.style.setProperty('--film-o', o.toFixed(3));
      root.style.setProperty('--film-tilt', `${((angle % 1) - 0.5) * -3}deg`);
    };
    const kick = () => {
      if (!running) {
        running = true;
        raf = requestAnimationFrame(() => { running = false; measure(); });
      }
    };
    measure();
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', kick);
    };
  }, [rootRef]);
}
