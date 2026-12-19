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
  /** Transparent canvas (clear alpha 0) so the page gradient shows through. */
  alpha?: boolean;
  onUnavailable?: () => void;
  build: (env: HostEnv) => HostScene;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Exact orbit distance so every point projects inside `fill` of the
 * half-viewport (|NDC| <= fill) for a camera at `polar`/`azimuth` looking
 * at `target`. For a point p relative to the target, with camera direction
 * d (target -> camera), right r and up u, its depth at orbit distance D is
 * D - p·d and NDCx = (p·r) / (depth * tan(hfov/2)); solving |NDCx| <= fill
 * (and the same for y) gives D >= p·d + |p·r| / (fill * tan(hfov/2)).
 * Taking the max over all points is the tightest distance that frames them
 * all — unlike a bounding-sphere fit it accounts for aspect and FOV, so a
 * wide deck in a wide canvas is not pushed needlessly far away.
 */
export function orbitFitDistance(
  points: THREE.Vector3[],
  target: THREE.Vector3,
  polar: number,
  azimuth: number,
  fovDeg: number,
  aspect: number,
  fill: number,
): number {
  const sinPolar = Math.sin(polar);
  const dir = new THREE.Vector3(
    sinPolar * Math.sin(azimuth),
    Math.cos(polar),
    sinPolar * Math.cos(azimuth),
  );
  // Camera right = normalize(cross(-dir, worldUp)); up = cross(right, -dir).
  const right = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
  const up = new THREE.Vector3().crossVectors(right, dir).negate();
  const tanV = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
  const tanH = tanV * Math.max(0.2, aspect);
  const rel = new THREE.Vector3();
  let best = 0;
  for (const point of points) {
    rel.copy(point).sub(target);
    const along = rel.dot(dir);
    best = Math.max(
      best,
      along + Math.abs(rel.dot(right)) / (fill * tanH),
      along + Math.abs(rel.dot(up)) / (fill * tanV),
    );
  }
  return best;
}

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
      alpha: opts.alpha ?? false,
      powerPreference: 'high-performance',
    });
    if (opts.alpha) renderer.setClearColor(0x000000, 0);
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
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.outputColorSpace = THREE.SRGBColorSpace;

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
