import * as THREE from 'three';

/**
 * Scene host: owns the WebGL renderer lifecycle shared by both 3D views —
 * WebGL availability check with a single `onUnavailable` call, pixel-ratio
 * cap, ResizeObserver sizing, RAF that pauses when the tab is hidden or the
 * container is offscreen, and full GPU disposal on teardown.
 */

export interface HostEnv {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  reducedMotion: boolean;
}

export interface HostScene {
  /** Called each rendered frame. `elapsed` only advances while visible. */
  update?: (dt: number, elapsed: number) => void;
  resize?: (width: number, height: number) => void;
  dispose?: () => void;
}

export interface MountOptions {
  fov?: number;
  near?: number;
  far?: number;
  background?: number;
  onUnavailable?: () => void;
  build: (env: HostEnv) => HostScene;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Deterministic RNG so the diorama/deck look identical on every load. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function disposeMaterial(material: THREE.Material): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (value instanceof THREE.Texture) value.dispose();
  }
  material.dispose();
}

/** Dispose every geometry/material/texture under `root`. Safe to call twice. */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = (mesh as THREE.Mesh).material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    if (Array.isArray(material)) material.forEach(disposeMaterial);
    else if (material) disposeMaterial(material);
  });
}

/**
 * Mount a scene into `container`. Returns a handle, or null (after calling
 * `onUnavailable` exactly once) when WebGL is unavailable or setup fails —
 * the parent then shows its non-3D fallback.
 */
export function mountScene(
  container: HTMLElement,
  opts: MountOptions,
): { dispose: () => void } | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    if (!renderer.getContext()) throw new Error('WebGL context unavailable');
  } catch {
    opts.onUnavailable?.();
    return null;
  }

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  if (opts.background !== undefined) scene.background = new THREE.Color(opts.background);
  const camera = new THREE.PerspectiveCamera(opts.fov ?? 42, 1, opts.near ?? 0.5, opts.far ?? 400);

  const canvas = renderer.domElement;
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.outline = 'none';
  container.appendChild(canvas);

  let hostScene: HostScene;
  try {
    hostScene = opts.build({ renderer, scene, camera, canvas, reducedMotion });
  } catch {
    canvas.remove();
    renderer.dispose();
    renderer.forceContextLoss();
    opts.onUnavailable?.();
    return null;
  }

  let disposed = false;
  let raf = 0;
  let running = false;
  let intersecting = true;
  let lastNow = 0;
  let elapsed = 0;

  const applySize = (width: number, height: number) => {
    if (width <= 0 || height <= 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    hostScene.resize?.(width, height);
  };

  const frame = (now: number) => {
    if (disposed || !running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 0.016);
    lastNow = now;
    elapsed += dt;
    hostScene.update?.(dt, elapsed);
    renderer.render(scene, camera);
  };

  const syncRunning = () => {
    const shouldRun = !disposed && intersecting && !document.hidden;
    if (shouldRun && !running) {
      running = true;
      lastNow = 0;
      raf = requestAnimationFrame(frame);
    } else if (!shouldRun && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  };

  const resizeObserver = new ResizeObserver((entries) => {
    const rect = entries[0]?.contentRect;
    if (rect) applySize(rect.width, rect.height);
  });
  resizeObserver.observe(container);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      intersecting = entries[0]?.isIntersecting ?? true;
      syncRunning();
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(container);

  const onVisibility = () => syncRunning();
  document.addEventListener('visibilitychange', onVisibility);

  applySize(container.clientWidth || 320, container.clientHeight || 240);
  syncRunning();

  return {
    dispose: () => {
      if (disposed) return;
      disposed = true;
      running = false;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      try {
        hostScene.dispose?.();
      } finally {
        disposeObject(scene);
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
      }
    },
  };
}
