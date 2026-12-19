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
        if (mode === 'exit') p = -rect.top / Math.max(1, rect.height * 0.72);
        else if (mode === 'enter') p = (vh - rect.top) / (vh * 0.88);
        else p = (vh - rect.top) / (vh + rect.height);
        target.set(el, Math.min(1, Math.max(0, p)));
        const glide = el.querySelector<HTMLElement>('[data-glide]');
        if (glide) {
          const shift = Math.max(0, glide.scrollWidth - el.clientWidth);
          glide.style.setProperty('--shift', `${shift}px`);
        }
      }
    };

    const apply = (el: HTMLElement, p: number) => {
      el.style.setProperty('--p', p.toFixed(4));
      const name = el.dataset.scene;
      if (name) progressRef.current[name] = p;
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
