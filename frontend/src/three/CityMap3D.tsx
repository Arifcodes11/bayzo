import { useEffect, useRef, useState, type CSSProperties } from 'react';
import * as THREE from 'three';
import type { Lot } from '../types';
import { clamp, mountScene, mulberry32, orbitFitDistance, type HostEnv, type HostScene } from './host';
import { CanvasLabel, drawPill, LABEL_FONT, makeCanvasTexture, placeTooltip } from './labels';
import { OrbitRig } from './orbit';

export interface CityMap3DProps {
  lots: Lot[];
  /** Home scroll-scene progress (0..1 for the "city" scene), if driven. */
  scrollProgressRef?: { current: Record<string, number> };
  onSelectLot: (lotId: number) => void;
  onUnavailable?: () => void;
}

const SILVER = 0x8fb4ff;
const GREEN = '#2FD16B';
const CORAL = '#E4572E';

/** Approximate relative positions (x = east, z = south) by area name. */
const RAW_AREA_SPOTS: { keys: string[]; x: number; z: number }[] = [
  { keys: ['mg road', 'mg'], x: 0, z: 0 },
  { keys: ['indiranagar'], x: 13, z: -3 },
  { keys: ['koramangala'], x: 3, z: 11 },
  { keys: ['hsr'], x: 11, z: 12 },
  { keys: ['whitefield'], x: 24, z: -7 },
  { keys: ['electronic'], x: 5, z: 24 },
];
const RAW_FALLBACK_SPOTS = [
  { x: -13, z: -6 },
  { x: -14, z: 8 },
  { x: -7, z: 19 },
  { x: 19, z: 4 },
  { x: -4, z: -14 },
  { x: 17, z: 21 },
  { x: 27, z: 9 },
  { x: -18, z: -14 },
];
/** Arterial roads joining the areas (also kept clear of buildings). */
const RAW_MAIN_ROADS: [number, number, number, number][] = [
  [0, 0, 13, -3],
  [13, -3, 24, -7],
  [0, 0, 3, 11],
  [3, 11, 11, 12],
  [3, 11, 5, 24],
  [13, -3, 11, 12],
];

// Marker anchors are exaggerated x1.35 away from the city centre so the
// central decks (MG Road / Koramangala / HSR / Indiranagar) de-cluster and
// their labels stop overlapping. The camera fit (below) is computed from
// the label bounds, so all six labels stay inside the canvas through the
// full auto-rotate cycle.
const CITY_CENTRE = { x: 9, z: 7 };
const SPREAD = 1.35;
const pull = (x: number, z: number) => ({
  x: CITY_CENTRE.x + (x - CITY_CENTRE.x) * SPREAD,
  z: CITY_CENTRE.z + (z - CITY_CENTRE.z) * SPREAD,
});
const AREA_SPOTS = RAW_AREA_SPOTS.map((s) => ({ keys: s.keys, ...pull(s.x, s.z) }));
const FALLBACK_SPOTS = RAW_FALLBACK_SPOTS.map((s) => pull(s.x, s.z));
const MAIN_ROADS: [number, number, number, number][] = RAW_MAIN_ROADS.map(([x1, z1, x2, z2]) => {
  const a = pull(x1, z1);
  const b = pull(x2, z2);
  return [a.x, a.z, b.x, b.z];
});

const CITY_POLAR = 1.0;
const CITY_TARGET = new THREE.Vector3(CITY_CENTRE.x, 1.2, CITY_CENTRE.z);
const LABEL_W = 6.2;
const LABEL_H = (LABEL_W * 190) / 560;
const LABEL_Y = 8.1;
/** Reference camera distance for fixed-screen-size label scaling. */
const LABEL_REF_DIST = 58;
const BADGE_W = 1.55;

/**
 * Camera distance that keeps every area label readable at every azimuth:
 * worst-case over a full auto-rotate sweep of the exact projection fit
 * for label anchor points expanded by 55% of the label half-extents.
 * The remaining 45% is absorbed by the per-frame edge clamp that shifts
 * a label inward when it would cross the canvas edge (see update), so
 * labels never clip but the city is not pushed needlessly far away.
 */
function fitCityDistance(
  anchors: { x: number; z: number }[],
  aspect: number,
  fov: number,
): number {
  const spots = anchors.length > 0 ? anchors : AREA_SPOTS;
  let best = 0;
  for (let i = 0; i < 48; i++) {
    const azimuth = (i / 48) * Math.PI * 2;
    const sinPolar = Math.sin(CITY_POLAR);
    const dir = new THREE.Vector3(
      sinPolar * Math.sin(azimuth),
      Math.cos(CITY_POLAR),
      sinPolar * Math.cos(azimuth),
    );
    const right = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).negate();
    const points: THREE.Vector3[] = [];
    for (const spot of spots) {
      const anchor = new THREE.Vector3(spot.x, LABEL_Y, spot.z);
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          points.push(
            anchor
              .clone()
              .addScaledVector(right, (sx * LABEL_W * 0.8) / 2)
              .addScaledVector(up, (sy * LABEL_H * 0.8) / 2),
          );
        }
      }
    }
    best = Math.max(best, orbitFitDistance(points, CITY_TARGET, CITY_POLAR, azimuth, fov, aspect, 0.98));
  }
  return clamp(best, 30, 110);
}

function spotForLot(lot: Lot): { x: number; z: number } | null {
  const haystack = `${lot.area} ${lot.name}`.toLowerCase();
  for (const spot of AREA_SPOTS) {
    if (spot.keys.some((k) => haystack.includes(k))) return spot;
  }
  return null;
}

function assignPositions(lots: Lot[]): Map<number, { x: number; z: number }> {
  const result = new Map<number, { x: number; z: number }>();
  const usedAt = new Map<string, number>();
  let fallbackIdx = 0;
  for (const lot of lots) {
    let base = spotForLot(lot);
    if (!base) {
      base = FALLBACK_SPOTS[fallbackIdx % FALLBACK_SPOTS.length];
      fallbackIdx += 1;
    }
    const key = `${base.x},${base.z}`;
    const dup = usedAt.get(key) ?? 0;
    usedAt.set(key, dup + 1);
    if (dup === 0) {
      result.set(lot.id, { x: base.x, z: base.z });
    } else {
      // Second deck in the same area: orbit it around the first.
      const angle = dup * 2.4;
      result.set(lot.id, {
        x: base.x + Math.cos(angle) * 6.5,
        z: base.z + Math.sin(angle) * 6.5,
      });
    }
  }
  return result;
}

function distToSegment(px: number, pz: number, x1: number, z1: number, x2: number, z2: number) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz || 1;
  const t = clamp(((px - x1) * dx + (pz - z1) * dz) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
}

const wrapperStyle: CSSProperties = {
  position: 'relative',
  width: '100%',
  height: '100%',
  overflow: 'hidden',
  borderRadius: 'inherit',
  background: '#141412',
  fontFamily: 'inherit',
};
const tooltipStyle: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  zIndex: 4,
  pointerEvents: 'none',
  background: '#111111',
  color: '#F4F3EE',
  border: '1px solid rgba(143,180,255,0.5)',
  borderRadius: 10,
  padding: '6px 10px',
  fontSize: 12.5,
  lineHeight: 1.35,
  whiteSpace: 'pre-line',
  overflowWrap: 'break-word',
  maxWidth: 240,
  opacity: 0,
  transition: 'opacity 120ms ease',
  boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
};

function drawCountBadge(label: CanvasLabel, free: number): void {
  label.redraw((ctx, w, h) => {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(17,17,17,0.85)';
    ctx.stroke();
    ctx.fillStyle = '#111111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${free >= 10 ? 62 : 72}px ${LABEL_FONT}`;
    ctx.fillText(String(free), w / 2, h / 2 + 3);
  });
}

interface Marker {
  lotId: number;
  group: THREE.Group;
  pin: THREE.Group;
  pinMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
  label: CanvasLabel;
  badge: CanvasLabel;
  phase: number;
  hoverT: number;
  labelW: number;
  distScale: number;
  free: number;
  area: string;
}

export type CityTheme = 'light' | 'dark';

interface Palette {
  skyTop: string; skyBottom: string; fog: number;
  ground: string; groundSpeckA: string; groundSpeckB: string;
  slab: number; park: number; parkAlt: number; river: number;
  gridRoad: number; road: number; dash: number; dashOpacity: number;
  facade: string; facadeShade: string; windowLit: boolean;
  roofs: number[]; buildings: string[];
  treeA: number; treeB: number; trunk: number;
  platform: string; platformEdge: number; platformBase: number;
  hemiSky: number; hemiGround: number; hemiIntensity: number;
  sun: number; sunIntensity: number; emissiveIntensity: number;
  labelBg: string; labelStroke: string; labelText: string;
  chipBg: string; chipText: string;
}

const PALETTES: Record<CityTheme, Palette> = {
  light: {
    skyTop: '#fdf6df', skyBottom: '#e7efe0', fog: 0xe9efe0,
    ground: '#e9e5d6', groundSpeckA: 'rgba(90,80,50,0.09)', groundSpeckB: 'rgba(255,255,255,0.35)',
    slab: 0xd8d2bf, park: 0xa9cf92, parkAlt: 0x93c47d, river: 0x9fd3e8,
    gridRoad: 0xb3ab94, road: 0x8a8676, dash: 0xffffff, dashOpacity: 1,
    facade: '#f3ecdc', facadeShade: 'rgba(120,100,60,0.16)', windowLit: false,
    roofs: [0xc96f4a, 0xb85c43, 0x8a9a7b, 0xd9a441, 0x7d8fa3, 0xa4715c],
    buildings: ['#f6ead2', '#f2d8b8', '#e8dfc8', '#dfe6cf', '#f0cdb4', '#dde5ec', '#efe3d0', '#e6d3c3'],
    treeA: 0x4e9a51, treeB: 0x6db56a, trunk: 0x8a6a4f,
    platform: '#3a3a34', platformEdge: 0x8fb4ff, platformBase: 0x2c2c28,
    hemiSky: 0xfff4d6, hemiGround: 0xcfd8bd, hemiIntensity: 1.05,
    sun: 0xffe9bb, sunIntensity: 2.5, emissiveIntensity: 0.12,
    labelBg: 'rgba(255,255,255,0.96)', labelStroke: 'rgba(17,17,17,0.14)', labelText: '#111111',
    chipBg: 'rgba(255,255,255,0.88)', chipText: '#111111',
  },
  dark: {
    skyTop: '#0d0c0a', skyBottom: '#050505', fog: 0x070706,
    ground: '#171713', groundSpeckA: 'rgba(255,255,255,0.025)', groundSpeckB: 'rgba(0,0,0,0.16)',
    slab: 0x14120e, park: 0x16281a, parkAlt: 0x1c3320, river: 0x14242e,
    gridRoad: 0x2a2416, road: 0x1c1912, dash: 0x8fb4ff, dashOpacity: 1,
    facade: '#191713', facadeShade: 'rgba(0,0,0,0.5)', windowLit: true,
    roofs: [0x141210, 0x1d1912, 0x2a2114, 0x171a16],
    buildings: ['#8a7a5f', '#7a6a55', '#6f7a68', '#8a6a5a', '#5f6b7a', '#7d7466'],
    treeA: 0x2e5d3a, treeB: 0x3d7350, trunk: 0x4a3828,
    platform: '#161410', platformEdge: 0x8fb4ff, platformBase: 0x0e0d0b,
    hemiSky: 0xffe0a3, hemiGround: 0x1a160e, hemiIntensity: 0.75,
    sun: 0xffd98a, sunIntensity: 2.6, emissiveIntensity: 1.9,
    labelBg: 'rgba(17,17,17,0.92)', labelStroke: 'rgba(143,180,255,0.55)', labelText: '#F4F3EE',
    chipBg: 'rgba(17,17,17,0.82)', chipText: '#F4F3EE',
  },
};

function drawLotLabel(label: CanvasLabel, lot: Lot, pal: Palette): void {
  label.redraw((ctx, w, h) => {
    drawPill(ctx, w, h, pal.labelBg, pal.labelStroke);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.labelText;
    ctx.font = `700 56px ${LABEL_FONT}`;
    ctx.fillText(lot.area, w / 2, h / 2 - 36, w - 80);
    const free = lot.availableSlots > 0;
    const text = free ? `${lot.availableSlots} free` : 'Full';
    ctx.font = `600 42px ${LABEL_FONT}`;
    const textWidth = ctx.measureText(text).width;
    ctx.beginPath();
    ctx.arc(w / 2 - textWidth / 2 - 28, h / 2 + 40, 12, 0, Math.PI * 2);
    ctx.fillStyle = free ? GREEN : CORAL;
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = free ? GREEN : CORAL;
    ctx.fillText(text, w / 2 - textWidth / 2, h / 2 + 42);
  });
}

function buildCity(
  env: HostEnv,
  getProps: () => CityMap3DProps,
  tooltipRef: { current: HTMLDivElement | null },
  registerSync: (sync: (lots: Lot[]) => void) => void,
  theme: CityTheme,
): HostScene {
  const { scene, camera, canvas, reducedMotion } = env;
  const pal = PALETTES[theme];
  // Transparent canvas: no sky background — the hero gradient behind the
  // frame shows through and the CSS edge mask dissolves the diorama into
  // it. Fog (tighter than before) melts the ground/slab edges away.
  scene.background = null;
  scene.fog = new THREE.Fog(pal.fog, 58, 132);

  const hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, pal.hemiIntensity);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(pal.sun, pal.sunIntensity);
  sun.position.set(36, 48, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 48;
  sun.shadow.camera.bottom = -48;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 130;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.15;
  scene.add(sun);

  const rand = mulberry32(20261217);
  const reserved = [...AREA_SPOTS, ...FALLBACK_SPOTS];

  // --- Ground -------------------------------------------------------------
  const groundTexture = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rand() > 0.5 ? pal.groundSpeckA : pal.groundSpeckB;
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    // Subtle street-grid lines (tile repeats ~6.4 world units).
    ctx.strokeStyle = pal.groundSpeckA;
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, w, h);
  });
  groundTexture.repeat.set(28, 24);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 160),
    new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(6, 0, 7);
  ground.receiveShadow = true;
  ground.position.y = 0.02;
  scene.add(ground);

  // Diorama base slab so the city reads as a crafted miniature.
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(96, 1.6, 76),
    new THREE.MeshStandardMaterial({ color: pal.slab, roughness: 1, transparent: true, opacity: 0.55 }),
  );
  slab.position.set(6, -0.82, 7);
  slab.receiveShadow = true;
  scene.add(slab);

  // Parks (soft green patches) + a river ribbon accent.
  const parkSpots: [number, number, number][] = [
    [-20, -14, 7], [30, 18, 8], [-16, 24, 6.5], [36, -16, 6], [16, 30, 7], [-26, 6, 5.5],
  ];
  parkSpots.forEach(([x, z, r], i) => {
    const park = new THREE.Mesh(
      new THREE.CircleGeometry(r, 36),
      new THREE.MeshStandardMaterial({ color: i % 2 ? pal.parkAlt : pal.park, roughness: 1 }),
    );
    park.rotation.x = -Math.PI / 2;
    park.position.set(x, 0.035, z);
    park.scale.set(1.25, 0.8, 1);
    park.receiveShadow = true;
    scene.add(park);
  });
  const riverCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-38, 0, -24), new THREE.Vector3(-18, 0, -12),
    new THREE.Vector3(-24, 0, 4), new THREE.Vector3(-12, 0, 20),
    new THREE.Vector3(-18, 0, 38),
  ]);
  const river = new THREE.Mesh(
    new THREE.TubeGeometry(riverCurve, 48, 1.5, 8, false),
    new THREE.MeshStandardMaterial({ color: pal.river, roughness: 0.35 }),
  );
  river.scale.y = 0.12;
  river.position.y = 0.05;
  scene.add(river);

  // Warm glow pooling under the city centre.
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(36, 40),
    new THREE.MeshBasicMaterial({
      color: SILVER,
      transparent: true,
      opacity: theme === 'dark' ? 0.045 : 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(8, 0.01, 8);
  scene.add(glow);

  // --- Minor road grid ------------------------------------------------------
  const gridMat = new THREE.MeshBasicMaterial({
    color: pal.gridRoad,
    transparent: true,
    opacity: 0.9,
  });
  const gridTransforms: { x: number; z: number; len: number; vertical: boolean }[] = [];
  for (let x = -28; x <= 42; x += 7) gridTransforms.push({ x, z: 7, len: 63, vertical: true });
  for (let z = -21; z <= 35; z += 7) gridTransforms.push({ x: 7, z, len: 77, vertical: false });
  const grid = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), gridMat, gridTransforms.length);
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const qFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2));
    gridTransforms.forEach((t, i) => {
      m.compose(
        new THREE.Vector3(t.x, 0.015, t.z),
        t.vertical ? qFlat : q,
        new THREE.Vector3(t.len, 0.38, 1),
      );
      grid.setMatrixAt(i, m);
    });
  }
  scene.add(grid);

  // --- Arterial roads with dashed silver centrelines -----------------------
  const roadMat = new THREE.MeshStandardMaterial({ color: pal.road, roughness: 1 });
  const dashPositions: { x: number; z: number; angle: number }[] = [];
  const studPositions: { x: number; z: number }[] = [];
  for (const [x1, z1, x2, z2] of MAIN_ROADS) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const angle = Math.atan2(-(z2 - z1), x2 - x1);
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(len + 2.4, 2.7), roadMat);
    ribbon.geometry.rotateX(-Math.PI / 2);
    ribbon.position.set((x1 + x2) / 2, 0.03, (z1 + z2) / 2);
    ribbon.rotation.y = angle;
    ribbon.receiveShadow = true;
    scene.add(ribbon);
    const steps = Math.floor(len / 2.6);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      dashPositions.push({ x: x1 + (x2 - x1) * t, z: z1 + (z2 - z1) * t, angle });
    }
    const studSteps = Math.floor(len / 5.5);
    for (let i = 1; i < studSteps; i++) {
      const t = i / studSteps;
      const side = i % 2 === 0 ? 1.65 : -1.65;
      const nx = (-(z2 - z1) / len) * side;
      const nz = ((x2 - x1) / len) * side;
      studPositions.push({ x: x1 + (x2 - x1) * t + nx, z: z1 + (z2 - z1) * t + nz });
    }
  }
  const dashes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.15, 0.03, 0.22),
    new THREE.MeshBasicMaterial({ color: pal.dash, transparent: true, opacity: pal.dashOpacity }),
    dashPositions.length,
  );
  {
    const m = new THREE.Matrix4();
    const one = new THREE.Vector3(1, 1, 1);
    dashPositions.forEach((d, i) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d.angle, 0));
      m.compose(new THREE.Vector3(d.x, 0.055, d.z), q, one);
      dashes.setMatrixAt(i, m);
    });
  }
  scene.add(dashes);

  const studs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.15, 8, 6),
    new THREE.MeshBasicMaterial({ color: theme === 'dark' ? 0xffd97a : 0x8a9a7b }),
    studPositions.length,
  );
  {
    const m = new THREE.Matrix4();
    studPositions.forEach((s, i) => {
      m.makeTranslation(s.x, 0.5, s.z);
      studs.setMatrixAt(i, m);
    });
  }
  scene.add(studs);

  // --- Buildings (instanced, three height buckets for window density) ------
  const facadeTexture = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = pal.facade;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(rand() * w, rand() * h, 3, 3);
    }
    ctx.fillStyle = pal.facadeShade;
    ctx.fillRect(0, h - 10, w, 10);
  });
  const windowTexture = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const cols = 6;
    const rows = 10;
    for (let cx = 0; cx < cols; cx++) {
      for (let cy = 0; cy < rows; cy++) {
        if (rand() > 0.38) continue;
        const warm = rand() > 0.18;
        ctx.fillStyle = pal.windowLit
          ? (warm
            ? `rgba(255,210,122,${0.55 + rand() * 0.45})`
            : `rgba(207,230,255,${0.5 + rand() * 0.4})`)
          : `rgba(70,90,110,${0.5 + rand() * 0.35})`;
        ctx.fillRect(8 + cx * ((w - 16) / cols), 7 + cy * ((h - 14) / rows), 11, 7);
      }
    }
  });

  interface BuildingSpec { x: number; z: number; w: number; d: number; h: number; tint: THREE.Color }
  const buckets: BuildingSpec[][] = [[], [], []];
  for (let cx = -31.5; cx <= 45.5; cx += 7) {
    for (let cz = -24.5; cz <= 38.5; cz += 7) {
      const x = cx + (rand() - 0.5) * 1.2;
      const z = cz + (rand() - 0.5) * 1.2;
      const distCentre = Math.hypot(x - 4, z - 6);
      if (rand() < 0.14 + clamp((distCentre - 30) / 42, 0, 0.55)) continue;
      if (reserved.some((s) => Math.hypot(x - s.x, z - s.z) < 6.4)) continue;
      if (MAIN_ROADS.some(([a, b, c, d]) => distToSegment(x, z, a, b, c, d) < 3.6)) continue;
      const height =
        1.6 + Math.pow(rand(), 2.1) * (2.2 + 7.5 * Math.exp(-distCentre / 26));
      const spec: BuildingSpec = {
        x,
        z,
        w: 3.6 + rand() * 1.8,
        d: 3.6 + rand() * 1.8,
        h: height,
        tint: new THREE.Color(pal.buildings[Math.floor(rand() * pal.buildings.length)]),
      };
      buckets[height < 4 ? 0 : height < 7 ? 1 : 2].push(spec);
    }
  }
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
  buildingGeo.translate(0, 0.5, 0);
  const roofGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  const allBuildings = buckets.flat();
  buckets.forEach((specs, bucketIdx) => {
    if (specs.length === 0) return;
    const map = facadeTexture.clone();
    map.needsUpdate = true;
    map.repeat.set(2, [2, 4, 6][bucketIdx]);
    const emissiveMap = windowTexture.clone();
    emissiveMap.needsUpdate = true;
    emissiveMap.repeat.set(2, [2, 4, 6][bucketIdx]);
    const mat = new THREE.MeshStandardMaterial({
      map,
      emissive: theme === 'dark' ? 0xffb84d : 0x465a6e,
      emissiveMap,
      emissiveIntensity: pal.emissiveIntensity,
      roughness: 0.92,
    });
    const mesh = new THREE.InstancedMesh(buildingGeo, mat, specs.length);
    const m = new THREE.Matrix4();
    specs.forEach((s, i) => {
      m.compose(
        new THREE.Vector3(s.x, 0, s.z),
        new THREE.Quaternion(),
        new THREE.Vector3(s.w, s.h, s.d),
      );
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, s.tint);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, allBuildings.length);
  {
    const m = new THREE.Matrix4();
    allBuildings.forEach((s, i) => {
      m.compose(
        new THREE.Vector3(s.x, s.h + 0.07, s.z),
        new THREE.Quaternion(),
        new THREE.Vector3(s.w + 0.22, 0.16, s.d + 0.22),
      );
      roofs.setMatrixAt(i, m);
      roofs.setColorAt(i, new THREE.Color(pal.roofs[Math.floor(rand() * pal.roofs.length)]));
    });
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
  }
  roofs.castShadow = true;
  scene.add(roofs);

  // --- Trees ----------------------------------------------------------------
  const treeSpots: { x: number; z: number; s: number; round: boolean }[] = [];
  for (let i = 0; i < 420 && treeSpots.length < 150; i++) {
    const x = -30 + rand() * 72;
    const z = -23 + rand() * 62;
    if (reserved.some((s) => Math.hypot(x - s.x, z - s.z) < 4.6)) continue;
    if (MAIN_ROADS.some(([a, b, c, d]) => distToSegment(x, z, a, b, c, d) < 2.2)) continue;
    treeSpots.push({ x, z, s: 0.75 + rand() * 0.7, round: rand() > 0.5 });
  }
  const treeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  const cones = treeSpots.filter((t) => !t.round);
  const rounds = treeSpots.filter((t) => t.round);
  const addTrees = (spots: typeof treeSpots, geo: THREE.BufferGeometry, baseY: number) => {
    if (spots.length === 0) return;
    const mesh = new THREE.InstancedMesh(geo, treeMat, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach((t, i) => {
      m.compose(
        new THREE.Vector3(t.x, baseY * t.s, t.z),
        new THREE.Quaternion(),
        new THREE.Vector3(t.s, t.s, t.s),
      );
      mesh.setMatrixAt(i, m);
      const c = new THREE.Color(rand() > 0.5 ? pal.treeA : pal.treeB);
      c.offsetHSL(0, 0, (rand() - 0.5) * 0.06);
      mesh.setColorAt(i, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
  };
  addTrees(cones, new THREE.ConeGeometry(0.62, 1.8, 7), 0.9);
  addTrees(rounds, new THREE.SphereGeometry(0.68, 8, 6), 1.05);
  // Trunks for every tree.
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.09, 0.12, 0.7, 6),
    new THREE.MeshStandardMaterial({ color: pal.trunk, roughness: 1 }),
    treeSpots.length,
  );
  {
    const m = new THREE.Matrix4();
    treeSpots.forEach((tr, i) => {
      m.compose(new THREE.Vector3(tr.x, 0.35 * tr.s, tr.z), new THREE.Quaternion(),
        new THREE.Vector3(tr.s, tr.s, tr.s));
      trunks.setMatrixAt(i, m);
    });
  }
  scene.add(trunks);

  // Tiny cars parked/driving along the arterial roads.
  const carSpots: { x: number; z: number; angle: number }[] = [];
  for (const [x1, z1, x2, z2] of MAIN_ROADS) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.floor(len / 4.2);
    for (let i = 1; i < steps; i++) {
      if (rand() < 0.35) continue;
      const tt = i / steps;
      const side = i % 2 === 0 ? 0.72 : -0.72;
      carSpots.push({
        x: x1 + (x2 - x1) * tt + (-(z2 - z1) / len) * side,
        z: z1 + (z2 - z1) * tt + ((x2 - x1) / len) * side,
        angle: Math.atan2(-(z2 - z1), x2 - x1) + (side > 0 ? 0 : Math.PI),
      });
    }
  }
  const carColours = [0xd95f4b, 0x4a7ab5, 0xf2f0e6, 0x3d3d38, 0x7ab648, 0xe8a33d, 0x9a6ab5];
  const carBody = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.5, 0.34, 0.72),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.25 }),
    carSpots.length,
  );
  const carCabin = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.78, 0.3, 0.62),
    new THREE.MeshStandardMaterial({ color: theme === 'dark' ? 0x22282e : 0x9fc4d8, roughness: 0.25, metalness: 0.3 }),
    carSpots.length,
  );
  {
    const m = new THREE.Matrix4();
    const one = new THREE.Vector3(1, 1, 1);
    carSpots.forEach((c, i) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, c.angle, 0));
      m.compose(new THREE.Vector3(c.x, 0.24, c.z), q, one);
      carBody.setMatrixAt(i, m);
      carBody.setColorAt(i, new THREE.Color(carColours[Math.floor(rand() * carColours.length)]));
      m.compose(new THREE.Vector3(c.x, 0.54, c.z), q, one);
      carCabin.setMatrixAt(i, m);
    });
    if (carBody.instanceColor) carBody.instanceColor.needsUpdate = true;
  }
  carBody.castShadow = true;
  scene.add(carBody);
  scene.add(carCabin);

  // --- Deck markers -----------------------------------------------------------
  const platformTexture = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = pal.platform;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8fb4ff';
    ctx.lineWidth = 6;
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.strokeStyle = 'rgba(244,243,238,0.55)';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 5; i++) {
      const x = 28 + i * 40;
      ctx.beginPath();
      ctx.moveTo(x, 20);
      ctx.lineTo(x, 94);
      ctx.moveTo(x, h - 94);
      ctx.lineTo(x, h - 20);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(143,180,255,0.8)';
    for (let x = 24; x < w - 24; x += 34) ctx.fillRect(x, h / 2 - 3, 20, 6);
    const carColours = ['#8a8f96', '#5b6b7a', '#7a4a42', '#c8c2b4', '#4a5d50'];
    for (let i = 0; i < 5; i++) {
      if (rand() > 0.45) {
        ctx.fillStyle = carColours[Math.floor(rand() * carColours.length)];
        ctx.fillRect(34 + i * 40, 30, 28, 54);
      }
      if (rand() > 0.45) {
        ctx.fillStyle = carColours[Math.floor(rand() * carColours.length)];
        ctx.fillRect(34 + i * 40, h - 84, 28, 54);
      }
    }
  });
  platformTexture.wrapS = THREE.ClampToEdgeWrapping;
  platformTexture.wrapT = THREE.ClampToEdgeWrapping;

  const pinShape = new THREE.Shape();
  pinShape.moveTo(0, -1.3);
  pinShape.bezierCurveTo(0.55, -0.55, 0.68, -0.05, 0.68, 0.42);
  pinShape.bezierCurveTo(0.68, 0.95, 0.38, 1.28, 0, 1.28);
  pinShape.bezierCurveTo(-0.38, 1.28, -0.68, 0.95, -0.68, 0.42);
  pinShape.bezierCurveTo(-0.68, -0.05, -0.55, -0.55, 0, -1.3);
  const pinHole = new THREE.Path();
  pinHole.absarc(0, 0.48, 0.3, 0, Math.PI * 2, true);
  pinShape.holes.push(pinHole);
  const pinGeo = new THREE.ExtrudeGeometry(pinShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 24,
  });
  pinGeo.translate(0, 0, -0.17);

  const trimGeo = new THREE.BoxGeometry(5.85, 0.14, 5.85);
  const trimMat = new THREE.MeshStandardMaterial({
    color: SILVER,
    emissive: 0x6b5200,
    emissiveIntensity: 0.5,
    roughness: 0.6,
  });
  const platformGeo = new THREE.BoxGeometry(5.6, 0.36, 5.6);
  const platformMat = new THREE.MeshStandardMaterial({ color: pal.platformBase, roughness: 1 });
  const platformTopGeo = new THREE.PlaneGeometry(5.6, 5.6);
  platformTopGeo.rotateX(-Math.PI / 2);
  const platformTopMat = new THREE.MeshStandardMaterial({ map: platformTexture, roughness: 1 });
  const beamGeo = new THREE.CylinderGeometry(0.16, 0.55, 3.6, 16, 1, true);
  const ringGeo = new THREE.RingGeometry(3.35, 3.62, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const hitGeo = new THREE.CylinderGeometry(3.4, 3.4, 9.5, 10);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const markers = new Map<number, Marker>();
  let hitList: THREE.Object3D[] = [];
  let markerKey = '';
  let hoveredId: number | null = null;
  let viewAspect = 1.08;
  let viewFov = 46;
  let rigRef: OrbitRig | null = null;
  let baseFit = 58;

  const setPinColour = (marker: Marker, free: number) => {
    if (free > 0) {
      marker.pinMat.color.setHex(SILVER);
      marker.pinMat.emissive.setHex(0x7a5c00);
    } else {
      marker.pinMat.color.setHex(0x6b6b66);
      marker.pinMat.emissive.setHex(0x1c1c1c);
    }
  };

  const removeMarkers = () => {
    for (const marker of markers.values()) {
      scene.remove(marker.group);
      marker.label.dispose();
      marker.badge.dispose();
      marker.pinMat.dispose();
      marker.ringMat.dispose();
      marker.beamMat.dispose();
    }
    markers.clear();
    hitList = [];
    hoveredId = null;
  };

  const sync = (lots: Lot[]) => {
    // Id + area + order: a reorder/relabel at the same id set must rebuild
    // positions and labels, not leave a label over another lot's pin.
    const key = lots.map((l) => `${l.id}:${l.area}`).join(',');
    if (key !== markerKey) {
      markerKey = key;
      removeMarkers();
      const positions = assignPositions(lots);
      lots.forEach((lot, idx) => {
        const pos = positions.get(lot.id) ?? { x: 0, z: 0 };
        const group = new THREE.Group();
        group.position.set(pos.x, 0, pos.z);

        const trim = new THREE.Mesh(trimGeo, trimMat);
        trim.position.y = 0.07;
        group.add(trim);
        const platform = new THREE.Mesh(platformGeo, platformMat);
        platform.position.y = 0.32;
        platform.castShadow = true;
        platform.receiveShadow = true;
        group.add(platform);
        const top = new THREE.Mesh(platformTopGeo, platformTopMat);
        top.position.y = 0.51;
        top.receiveShadow = true;
        group.add(top);

        const ringMat = new THREE.MeshBasicMaterial({
          color: SILVER,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.y = 0.06;
        ring.renderOrder = 2;
        group.add(ring);

        const beamMat = new THREE.MeshBasicMaterial({
          color: SILVER,
          transparent: true,
          opacity: 0.13,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.y = 2.1;
        beam.renderOrder = 3;
        group.add(beam);

        const pinMat = new THREE.MeshStandardMaterial({
          color: SILVER,
          emissive: 0x7a5c00,
          emissiveIntensity: 0.55,
          roughness: 0.35,
          // Pins always read in front of labels and buildings.
          depthTest: false,
          depthWrite: false,
        });
        const pin = new THREE.Group();
        const pinMesh = new THREE.Mesh(pinGeo, pinMat);
        pinMesh.scale.setScalar(1.55);
        pinMesh.renderOrder = 20;
        pinMesh.castShadow = true;
        pin.add(pinMesh);
        pin.position.y = 4.5;
        group.add(pin);

        const label = new CanvasLabel(560, 190, LABEL_W);
        label.sprite.position.y = LABEL_Y;
        label.sprite.renderOrder = 10;
        group.add(label.sprite);
        drawLotLabel(label, lot, pal);
        const badge = new CanvasLabel(160, 160, BADGE_W);
        badge.sprite.position.y = 5.24;
        badge.sprite.renderOrder = 21;
        group.add(badge.sprite);
        drawCountBadge(badge, lot.availableSlots);

        const hit = new THREE.Mesh(hitGeo, hitMat);
        hit.position.y = 4.2;
        hit.userData.lotId = lot.id;
        group.add(hit);
        platform.userData.lotId = lot.id;
        top.userData.lotId = lot.id;
        // Hit cylinder + platform only: label sprites are decorations and
        // must not intercept the ray (their edge-clamp shift would also
        // move the clickable area away from the pin).
        hitList.push(hit, platform, top);

        const marker: Marker = {
          lotId: lot.id,
          group,
          pin,
          pinMat,
          ring,
          ringMat,
          beamMat,
          label,
          badge,
          phase: idx * 1.37,
          hoverT: 0,
          labelW: LABEL_W,
          distScale: 1,
          free: lot.availableSlots,
          area: lot.area,
        };
        setPinColour(marker, lot.availableSlots);
        markers.set(lot.id, marker);
        scene.add(group);
      });
      if (rigRef && !rigRef.hasInteracted) {
        const anchors = [...markers.values()].map((m) => ({
          x: m.group.position.x,
          z: m.group.position.z,
        }));
        rigRef.setRadius(fitCityDistance(anchors, viewAspect, viewFov));
      }
      return;
    }
    // Same decks: refresh labels / pin colour in place, no scene rebuild.
    for (const lot of lots) {
      const marker = markers.get(lot.id);
      if (!marker) continue;
      if (marker.free !== lot.availableSlots || marker.area !== lot.area) {
        marker.free = lot.availableSlots;
        marker.area = lot.area;
        drawLotLabel(marker.label, lot, pal);
        drawCountBadge(marker.badge, lot.availableSlots);
        setPinColour(marker, lot.availableSlots);
      }
    }
  };
  registerSync(sync);
  sync(getProps().lots);

  // --- Interaction ------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  raycaster.camera = camera;
  const ndc = new THREE.Vector2();
  const pick = (x: number, y: number): number | null => {
    // Same rect the orbit rig measured x/y against (see Deck3D pick).
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(hitList, false);
    const id = hits[0]?.object.userData.lotId;
    return typeof id === 'number' ? id : null;
  };

  const hideTooltip = () => {
    const el = tooltipRef.current;
    if (el) el.style.opacity = '0';
  };
  const showTooltip = (x: number, y: number, lot: Lot) => {
    const el = tooltipRef.current;
    if (!el) return;
    const freeText = lot.availableSlots > 0 ? `${lot.availableSlots} free` : 'Full';
    el.textContent = `${lot.name}\n${freeText} · ₹${Math.round(lot.pricePerHour)}/hr`;
    const rect = canvas.getBoundingClientRect();
    // Offset from the cursor and clamped by measured size, so long lot
    // names wrap inside the canvas instead of truncating at the edge or
    // covering the area label being hovered.
    placeTooltip(el, x, y, rect.width || 320, rect.height || 240);
  };

  const initialAnchors = [...markers.values()].map((m) => ({
    x: m.group.position.x,
    z: m.group.position.z,
  }));
  const initialFit = fitCityDistance(initialAnchors, viewAspect, viewFov);
  baseFit = initialFit;
  const rig = new OrbitRig(camera, {
    target: CITY_TARGET.clone(),
    radius: initialFit,
    minRadius: 26,
    maxRadius: Math.max(84, initialFit * 1.45),
    azimuth: 0.32,
    polar: CITY_POLAR,
    minPolar: 0.5,
    maxPolar: 1.22,
    autoRotateSpeed: 0.05,
    idleResumeMs: 4000,
    reducedMotion,
    onTap: (x, y) => {
      const id = pick(x, y);
      if (id !== null) getProps().onSelectLot(id);
    },
    onHover: (x, y) => {
      const id = pick(x, y);
      hoveredId = id;
      canvas.style.cursor = id !== null ? 'pointer' : 'grab';
      const lot = id !== null ? getProps().lots.find((l) => l.id === id) : undefined;
      if (lot) showTooltip(x, y, lot);
      else hideTooltip();
    },
    onHoverLeave: () => {
      hoveredId = null;
      hideTooltip();
    },
  });
  rig.attach(canvas);
  rigRef = rig;

  const labelWorld = new THREE.Vector3();
  const labelEdge = new THREE.Vector3();
  const camRight = new THREE.Vector3();

  return {
    update: (dt, elapsed) => {
      // Scroll scene 4: as the section enters, the camera flies across
      // the city (azimuth sweep + dolly-in) and pins light one by one.
      // Any user drag takes over permanently (hasInteracted).
      const intro = getProps().scrollProgressRef?.current.city;
      const introP = typeof intro === 'number' ? Math.min(1, Math.max(0, intro)) : 1;
      if (!rig.hasInteracted && !reducedMotion && introP < 0.999) {
        const e = 1 - Math.pow(1 - introP, 3); // easeOutCubic
        rig.setAzimuth(-0.62 + e * 0.94); // lands on the resting 0.32
        rig.setRadius(baseFit * (1.38 - 0.38 * e));
      }
      rig.update(dt);
      // Edge clamp: shift any label sprite inward (via its anchor) just
      // enough to stay inside the canvas, instead of clipping at the
      // edge during auto-rotate or after a user zoom. The fitted radius
      // keeps this shift small; the anchor cap stops labels detaching
      // from their pin when zoomed far in.
      camera.updateMatrixWorld();
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      for (const marker of markers.values()) {
        labelWorld.set(marker.group.position.x, LABEL_Y, marker.group.position.z);
        // Fixed-screen-size feel: world size grows with camera distance,
        // capped so foreground labels never balloon and background
        // labels stay readable.
        const dist = camera.position.distanceTo(labelWorld);
        marker.distScale = clamp(dist / LABEL_REF_DIST, 0.62, 1.08);
        marker.labelW = LABEL_W * marker.distScale;
        marker.label.sprite.scale.set(
          marker.labelW,
          (marker.labelW * 190) / 560,
          1,
        );
        labelEdge.copy(labelWorld).addScaledVector(camRight, marker.labelW / 2);
        const centre = labelWorld.clone().project(camera);
        const edge = labelEdge.project(camera);
        const halfW = Math.abs(edge.x - centre.x);
        const halfH = halfW * (190 / 560) * (canvas.clientWidth / Math.max(1, canvas.clientHeight));
        let centerX = 0.5;
        let centerY = 0.5;
        if (halfW > 0.001) {
          const excessX = Math.abs(centre.x) + halfW - 0.97;
          if (excessX > 0) centerX = 0.5 + (Math.sign(centre.x) * excessX) / (2 * halfW);
        }
        if (halfH > 0.001) {
          const excessY = Math.abs(centre.y) + halfH - 0.97;
          if (excessY > 0) centerY = 0.5 + (Math.sign(centre.y) * excessY) / (2 * halfH);
        }
        marker.label.sprite.center.set(clamp(centerX, 0.08, 0.92), clamp(centerY, 0.08, 0.92));
      }
      let pinIndex = 0;
      for (const marker of markers.values()) {
        // Pins light sequentially with scroll progress (all lit at rest).
        const lit = reducedMotion
          ? 1
          : Math.min(1, Math.max(0, introP * (markers.size + 1) - pinIndex));
        pinIndex += 1;
        marker.pinMat.emissiveIntensity = 0.12 + lit * 0.55;
        const target = marker.lotId === hoveredId ? 1 : 0;
        marker.hoverT += (target - marker.hoverT) * Math.min(1, dt * 10);
        marker.pin.scale.setScalar(1 + marker.hoverT * 0.16);
        marker.badge.sprite.scale.setScalar(BADGE_W * clamp(marker.distScale, 0.72, 1.05) * (1 + marker.hoverT * 0.18));
        marker.pin.rotation.y = rig.currentAzimuth;
        if (reducedMotion) {
          marker.pin.position.y = 4.5 + marker.hoverT * 0.45;
          marker.badge.sprite.position.y = 5.24 + marker.hoverT * 0.45;
          marker.ringMat.opacity = (0.35 + marker.hoverT * 0.3) * (0.25 + lit * 0.75);
          marker.ring.scale.setScalar(1);
          marker.beamMat.opacity = 0.13 * (0.25 + lit * 0.75);
        } else {
          marker.pin.position.y = 4.5 + Math.sin(elapsed * 1.7 + marker.phase) * 0.28 + marker.hoverT * 0.45;
          marker.badge.sprite.position.y = 5.24 + Math.sin(elapsed * 1.7 + marker.phase) * 0.28 + marker.hoverT * 0.45;
          const pulse = (elapsed * 0.45 + marker.phase * 0.23) % 1;
          marker.ring.scale.setScalar(1 + pulse * 0.45);
          marker.ringMat.opacity = ((1 - pulse) * 0.55 + marker.hoverT * 0.25) * (0.2 + lit * 0.8);
          marker.beamMat.opacity = (0.11 + Math.sin(elapsed * 2 + marker.phase) * 0.04) * (0.2 + lit * 0.8);
        }
      }
    },
    resize: (width, height) => {
      const aspect = width / Math.max(1, height);
      viewAspect = aspect;
      viewFov = aspect < 1 ? 55 : 46;
      camera.fov = viewFov;
      camera.updateProjectionMatrix();
      if (!rig.hasInteracted) {
        const anchors = [...markers.values()].map((m) => ({
          x: m.group.position.x,
          z: m.group.position.z,
        }));
        const fit = fitCityDistance(anchors, aspect, viewFov);
        baseFit = fit;
        rig.setRadiusLimits(26, Math.max(84, fit * 1.45));
        rig.setRadius(fit);
      }
    },
    dispose: () => {
      rig.detach();
      removeMarkers();
      // Only clones of these reached the GPU; host disposal covers those.
      facadeTexture.dispose();
      windowTexture.dispose();
    },
  };
}

function currentTheme(): CityTheme {
  return typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'dark'
    ? 'dark'
    : 'light';
}

export default function CityMap3D(props: CityMap3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [theme, setTheme] = useState<CityTheme>(currentTheme);
  const propsRef = useRef(props);
  propsRef.current = props;
  const syncRef = useRef<((lots: Lot[]) => void) | null>(null);
  const unavailableCalled = useRef(false);

  // Restyle the diorama when the site theme toggles.
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(currentTheme()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handle = mountScene(container, {
      fov: 46,
      alpha: true,
      onUnavailable: () => {
        if (!unavailableCalled.current) {
          unavailableCalled.current = true;
          propsRef.current.onUnavailable?.();
        }
        setFailed(true);
      },
      build: (env) =>
        buildCity(
          env,
          () => propsRef.current,
          tooltipRef,
          (sync) => {
            syncRef.current = sync;
          },
          theme,
        ),
    });
    return () => {
      syncRef.current = null;
      handle?.dispose();
    };
  }, [theme]);

  useEffect(() => {
    syncRef.current?.(props.lots);
  }, [props.lots]);

  return (
    <div
      ref={containerRef}
      style={{ ...wrapperStyle, background: 'transparent' }}
      aria-label="3D map of Bayzo parking decks"
    >
      {!failed && <div ref={tooltipRef} style={tooltipStyle} />}
    </div>
  );
}
