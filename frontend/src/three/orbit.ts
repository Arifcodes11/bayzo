import * as THREE from 'three';

/**
 * Minimal hand-rolled orbit rig: drag to orbit (azimuth/polar clamped),
 * wheel + two-finger pinch to zoom (clamped), tap detection that is
 * distinguished from drags by a movement threshold, hover reporting for
 * mouse pointers, and gentle auto-rotate that pauses on interaction.
 *
 * The canvas gets `touch-action: pan-y`, so vertical touch drags still
 * scroll the page while horizontal drags orbit. Pinch uses two pointers.
 */
export interface OrbitRigOptions {
  target: THREE.Vector3;
  radius: number;
  minRadius: number;
  maxRadius: number;
  /** Radians around Y. 0 = camera due south (+Z) of target. */
  azimuth: number;
  /** Radians from +Y. Smaller = more top-down. */
  polar: number;
  minPolar: number;
  maxPolar: number;
  /** Radians/sec of auto-rotate. 0 disables. */
  autoRotateSpeed?: number;
  /** Deck behaviour: rotate only until the first interaction, ever. */
  autoRotateUntilInteract?: boolean;
  /** City behaviour: resume auto-rotate after this idle gap. */
  idleResumeMs?: number;
  reducedMotion?: boolean;
  /** Tap (click without drag), coords in CSS px relative to canvas. */
  onTap?: (x: number, y: number) => void;
  /** Mouse move with no buttons held, coords relative to canvas. */
  onHover?: (x: number, y: number) => void;
  onHoverLeave?: () => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class OrbitRig {
  hasInteracted = false;

  private camera: THREE.PerspectiveCamera;
  private opts: OrbitRigOptions;
  private canvas: HTMLCanvasElement | null = null;

  // Goal values (input writes here) and damped current values (camera).
  private azimuth: number;
  private polar: number;
  private radius: number;
  private curAzimuth: number;
  private curPolar: number;
  private curRadius: number;
  private target: THREE.Vector3;

  private pointers = new Map<number, { x: number; y: number }>();
  private downX = 0;
  private downY = 0;
  private downT = 0;
  private moved = 0;
  private multiTouch = false;
  private pinchDist = 0;
  private pinchRadius = 0;
  private lastInteractAt = -Infinity;
  private hovering = false;
  private spherical = new THREE.Spherical();
  private offset = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera, opts: OrbitRigOptions) {
    this.camera = camera;
    this.opts = opts;
    this.target = opts.target.clone();
    this.azimuth = this.curAzimuth = opts.azimuth;
    this.polar = this.curPolar = clamp(opts.polar, opts.minPolar, opts.maxPolar);
    this.radius = this.curRadius = clamp(opts.radius, opts.minRadius, opts.maxRadius);
    this.applyCamera();
  }

  /** Current (damped) azimuth — useful for billboarding pins around Y. */
  get currentAzimuth(): number {
    return this.curAzimuth;
  }

  /** Goal azimuth (input target, before damping) — for framing maths. */
  get goalAzimuth(): number {
    return this.azimuth;
  }

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    canvas.style.touchAction = 'pan-y';
    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  detach(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    canvas.removeEventListener('wheel', this.onWheel);
    this.pointers.clear();
    this.canvas = null;
  }

  setTarget(target: THREE.Vector3): void {
    this.target.copy(target);
  }

  /** Programmatic radius (e.g. responsive fit before first interaction). */
  setRadius(radius: number, snap = false): void {
    this.radius = clamp(radius, this.opts.minRadius, this.opts.maxRadius);
    if (snap) this.curRadius = this.radius;
  }

  /** Programmatic azimuth goal (scroll-driven camera fly-in); damping smooths it. */
  setAzimuth(azimuth: number): void {
    this.azimuth = azimuth;
  }

  setRadiusLimits(min: number, max: number): void {
    this.opts.minRadius = min;
    this.opts.maxRadius = max;
    this.radius = clamp(this.radius, min, max);
  }

  update(dt: number): void {
    const speed = this.opts.autoRotateSpeed ?? 0;
    // Pause auto-rotate while the mouse hovers: the scene must not drift
    // under the cursor while the user aims at a bay/pin, otherwise the
    // hover highlight and the eventual tap land on different targets.
    if (speed !== 0 && !this.opts.reducedMotion && this.pointers.size === 0 && !this.hovering) {
      const idleFor = performance.now() - this.lastInteractAt;
      const shouldRotate = this.opts.autoRotateUntilInteract
        ? !this.hasInteracted
        : idleFor > (this.opts.idleResumeMs ?? 4000);
      if (shouldRotate) this.azimuth += speed * dt;
    }
    const k = 1 - Math.exp(-dt * 7);
    this.curAzimuth += (this.azimuth - this.curAzimuth) * k;
    this.curPolar += (this.polar - this.curPolar) * k;
    this.curRadius += (this.radius - this.curRadius) * k;
    this.applyCamera();
  }

  private applyCamera(): void {
    this.spherical.set(this.curRadius, this.curPolar, this.curAzimuth);
    this.offset.setFromSpherical(this.spherical);
    this.camera.position.copy(this.target).add(this.offset);
    this.camera.lookAt(this.target);
  }

  private markInteract(): void {
    this.hasInteracted = true;
    this.lastInteractAt = performance.now();
  }

  private relPos(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.canvas) return;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best-effort */
    }
    const p = this.relPos(e);
    this.pointers.set(e.pointerId, p);
    this.hovering = false;
    this.markInteract();
    // Freeze damping drift the moment a press starts: without this the
    // camera keeps easing toward its goal during the press, so the scene
    // shifts between aim (pointerdown / last hover) and tap (pointerup)
    // and a click near a bay boundary picks the neighbouring bay.
    this.curAzimuth = this.azimuth;
    this.curPolar = this.polar;
    this.curRadius = this.radius;
    this.applyCamera();
    if (this.pointers.size === 1) {
      this.downX = p.x;
      this.downY = p.y;
      this.downT = performance.now();
      this.moved = 0;
      this.multiTouch = false;
      this.canvas.style.cursor = 'grabbing';
    } else if (this.pointers.size === 2) {
      this.multiTouch = true;
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchRadius = this.radius;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.canvas) return;
    const p = this.relPos(e);
    const prev = this.pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        this.hovering = true;
        this.opts.onHover?.(p.x, p.y);
      }
      return;
    }
    this.pointers.set(e.pointerId, p);
    this.markInteract();
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist > 0 && this.pinchDist > 0) {
        this.radius = clamp(
          (this.pinchRadius * this.pinchDist) / dist,
          this.opts.minRadius,
          this.opts.maxRadius,
        );
      }
      return;
    }
    if (this.pointers.size !== 1) return;
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    this.moved = Math.max(this.moved, Math.hypot(p.x - this.downX, p.y - this.downY));
    this.azimuth -= dx * 0.0052;
    this.polar = clamp(this.polar - dy * 0.0042, this.opts.minPolar, this.opts.maxPolar);
  };

  private endPointer(e: PointerEvent, isTapCandidate: boolean): void {
    if (!this.canvas) return;
    const wasSingle = this.pointers.size === 1 && this.pointers.has(e.pointerId);
    this.pointers.delete(e.pointerId);
    this.lastInteractAt = performance.now();
    if (this.pointers.size === 1) {
      // One finger remains after a pinch: re-anchor so the orbit doesn't
      // jump, and make sure lifting it can't count as a tap.
      const [remaining] = [...this.pointers.values()];
      this.downX = remaining.x;
      this.downY = remaining.y;
      this.moved = Infinity;
    }
    if (this.pointers.size === 0) this.canvas.style.cursor = 'grab';
    if (
      isTapCandidate &&
      wasSingle &&
      !this.multiTouch &&
      this.moved < 7 &&
      performance.now() - this.downT < 600
    ) {
      // Pick at the pointerdown (aim) point, not pointerup: within the
      // tap movement threshold the up-point can already be across a bay
      // boundary, which is not where the user aimed.
      this.opts.onTap?.(this.downX, this.downY);
    }
  }

  private onPointerUp = (e: PointerEvent): void => this.endPointer(e, true);
  private onPointerCancel = (e: PointerEvent): void => this.endPointer(e, false);

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.hovering = false;
      this.opts.onHoverLeave?.();
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.markInteract();
    this.radius = clamp(
      this.radius * Math.exp(e.deltaY * 0.0011),
      this.opts.minRadius,
      this.opts.maxRadius,
    );
  };
}
