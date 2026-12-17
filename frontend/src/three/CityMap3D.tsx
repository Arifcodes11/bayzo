import { useEffect, useRef, useState, type CSSProperties } from 'react';
import * as THREE from 'three';
import type { Lot } from '../types';
import { clamp, mountScene, mulberry32, orbitFitDistance, type HostEnv, type HostScene } from './host';
import { CanvasLabel, drawPill, LABEL_FONT, makeCanvasTexture, placeTooltip } from './labels';
import { OrbitRig } from './orbit';

export interface CityMap3DProps {
  lots: Lot[];
  onSelectLot: (lotId: number) => void;
  onUnavailable?: () => void;
}

const YELLOW = 0xffc700;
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

// Marker spread is pulled 12% toward the city centre and the camera fit
// (below) is computed from the label bounds, so all six area labels stay
// inside the canvas through the full auto-rotate cycle. At the old fixed
// radius 44 the Whitefield / Electronic City labels (the widest-spread
// markers, 10.5 units wide) clipped at both edges.
const CITY_CENTRE = { x: 9, z: 7 };
const SPREAD = 0.88;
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

const CITY_POLAR = 0.96;
const CITY_TARGET = new THREE.Vector3(CITY_CENTRE.x, 1.2, CITY_CENTRE.z);
const LABEL_W = 9.8;
const LABEL_H = (LABEL_W * 190) / 560;
const LABEL_Y = 7.5;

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
              .addScaledVector(right, (sx * LABEL_W * 0.55) / 2)
              .addScaledVector(up, (sy * LABEL_H * 0.55) / 2),
          );
        }
      }
    }
    best = Math.max(best, orbitFitDistance(points, CITY_TARGET, CITY_POLAR, azimuth, fov, aspect, 0.95));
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
const chipStyle: CSSProperties = {
  position: 'absolute',
  left: 12,
  bottom: 12,
  zIndex: 3,
  pointerEvents: 'none',
  background: 'rgba(17,17,17,0.82)',
  color: '#F4F3EE',
  border: '1px solid rgba(255,199,0,0.35)',
  borderRadius: 999,
  padding: '6px 12px',
  fontSize: 12,
  letterSpacing: '0.02em',
  backdropFilter: 'blur(6px)',
  whiteSpace: 'nowrap',
};
const tooltipStyle: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  zIndex: 4,
  pointerEvents: 'none',
  background: '#111111',
  color: '#F4F3EE',
  border: '1px solid rgba(255,199,0,0.5)',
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

interface Marker {
  lotId: number;
  group: THREE.Group;
  pin: THREE.Group;
  pinMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
  label: CanvasLabel;
  phase: number;
  hoverT: number;
  free: number;
  area: string;
}

function drawLotLabel(label: CanvasLabel, lot: Lot): void {
  label.redraw((ctx, w, h) => {
    drawPill(ctx, w, h, 'rgba(17,17,17,0.92)', 'rgba(255,199,0,0.55)');
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F4F3EE';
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
): HostScene {
  const { scene, camera, canvas, reducedMotion } = env;
  scene.fog = new THREE.Fog(0x111110, 78, 170);

  const hemi = new THREE.HemisphereLight(0x9db4d6, 0x201d16, 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe3ae, 2.4);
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
    ctx.fillStyle = '#141412';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.16)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  });
  groundTexture.repeat.set(28, 24);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 160),
    new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(6, 0, 7);
  ground.receiveShadow = true;
  scene.add(ground);

  // Warm glow pooling under the city centre.
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(36, 40),
    new THREE.MeshBasicMaterial({
      color: YELLOW,
      transparent: true,
      opacity: 0.045,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(8, 0.01, 8);
  scene.add(glow);

  // --- Minor road grid ------------------------------------------------------
  const gridMat = new THREE.MeshBasicMaterial({
    color: 0x35352d,
    transparent: true,
    opacity: 0.85,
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
        new THREE.Vector3(t.len, 0.16, 1),
      );
      grid.setMatrixAt(i, m);
    });
  }
  scene.add(grid);

  // --- Arterial roads with dashed yellow centrelines -----------------------
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x23231e, roughness: 1 });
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
    new THREE.MeshBasicMaterial({ color: YELLOW, transparent: true, opacity: 0.8 }),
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
    new THREE.MeshBasicMaterial({ color: 0xffd97a }),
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
    ctx.fillStyle = '#26261f';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(rand() * w, rand() * h, 3, 3);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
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
        ctx.fillStyle = warm
          ? `rgba(255,210,122,${0.55 + rand() * 0.45})`
          : `rgba(207,230,255,${0.5 + rand() * 0.4})`;
        ctx.fillRect(8 + cx * ((w - 16) / cols), 7 + cy * ((h - 14) / rows), 11, 7);
      }
    }
  });

  interface BuildingSpec { x: number; z: number; w: number; d: number; h: number; tint: THREE.Color }
  const buckets: BuildingSpec[][] = [[], [], []];
  for (let cx = -24.5; cx <= 38.5; cx += 7) {
    for (let cz = -17.5; cz <= 31.5; cz += 7) {
      const x = cx + (rand() - 0.5) * 1.2;
      const z = cz + (rand() - 0.5) * 1.2;
      const distCentre = Math.hypot(x - 4, z - 6);
      if (rand() < 0.14 + clamp((distCentre - 30) / 42, 0, 0.55)) continue;
      if (reserved.some((s) => Math.hypot(x - s.x, z - s.z) < 6.4)) continue;
      if (MAIN_ROADS.some(([a, b, c, d]) => distToSegment(x, z, a, b, c, d) < 3.6)) continue;
      const height =
        1.6 + Math.pow(rand(), 2.1) * (2.2 + 7.5 * Math.exp(-distCentre / 26));
      const warm = 0.82 + rand() * 0.3;
      const spec: BuildingSpec = {
        x,
        z,
        w: 3.6 + rand() * 1.8,
        d: 3.6 + rand() * 1.8,
        h: height,
        tint: new THREE.Color(warm, warm * (0.96 + rand() * 0.05), warm * (0.88 + rand() * 0.08)),
      };
      buckets[height < 4 ? 0 : height < 7 ? 1 : 2].push(spec);
    }
  }
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
  buildingGeo.translate(0, 0.5, 0);
  const roofGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1b1b18, roughness: 1 });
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
      emissive: 0xffbe78,
      emissiveMap,
      emissiveIntensity: 1.15,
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
    });
  }
  roofs.castShadow = true;
  scene.add(roofs);

  // --- Trees ----------------------------------------------------------------
  const treeSpots: { x: number; z: number; s: number; round: boolean }[] = [];
  for (let i = 0; i < 260 && treeSpots.length < 90; i++) {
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
      const g = 0.75 + rand() * 0.5;
      mesh.setColorAt(i, new THREE.Color(0.1 * g, 0.24 * g, 0.15 * g));
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
  };
  addTrees(cones, new THREE.ConeGeometry(0.62, 1.8, 7), 0.9);
  addTrees(rounds, new THREE.SphereGeometry(0.68, 8, 6), 1.05);

  // --- Deck markers -----------------------------------------------------------
  const platformTexture = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1d1d19';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#FFC700';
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
    ctx.fillStyle = 'rgba(255,199,0,0.8)';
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
    color: YELLOW,
    emissive: 0x6b5200,
    emissiveIntensity: 0.5,
    roughness: 0.6,
  });
  const platformGeo = new THREE.BoxGeometry(5.6, 0.36, 5.6);
  const platformMat = new THREE.MeshStandardMaterial({ color: 0x191916, roughness: 1 });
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

  const setPinColour = (marker: Marker, free: number) => {
    if (free > 0) {
      marker.pinMat.color.setHex(YELLOW);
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
          color: YELLOW,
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
          color: YELLOW,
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
          color: YELLOW,
          emissive: 0x7a5c00,
          emissiveIntensity: 0.55,
          roughness: 0.35,
        });
        const pin = new THREE.Group();
        const pinMesh = new THREE.Mesh(pinGeo, pinMat);
        pinMesh.scale.setScalar(1.3);
        pinMesh.castShadow = true;
        pin.add(pinMesh);
        pin.position.y = 4.5;
        group.add(pin);

        const label = new CanvasLabel(560, 190, LABEL_W);
        label.sprite.position.y = LABEL_Y;
        group.add(label.sprite);
        drawLotLabel(label, lot);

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
          phase: idx * 1.37,
          hoverT: 0,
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
        drawLotLabel(marker.label, lot);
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
        labelEdge.copy(labelWorld).addScaledVector(camRight, LABEL_W / 2);
        const centre = labelWorld.clone().project(camera);
        const edge = labelEdge.project(camera);
        const halfW = Math.abs(edge.x - centre.x);
        const halfH = halfW * (LABEL_H / LABEL_W) * (canvas.clientWidth / Math.max(1, canvas.clientHeight));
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
      for (const marker of markers.values()) {
        const target = marker.lotId === hoveredId ? 1 : 0;
        marker.hoverT += (target - marker.hoverT) * Math.min(1, dt * 10);
        marker.pin.scale.setScalar(1 + marker.hoverT * 0.16);
        marker.pin.rotation.y = rig.currentAzimuth;
        if (reducedMotion) {
          marker.pin.position.y = 4.5;
          marker.ringMat.opacity = 0.35 + marker.hoverT * 0.3;
          marker.ring.scale.setScalar(1);
          marker.beamMat.opacity = 0.13;
        } else {
          marker.pin.position.y = 4.5 + Math.sin(elapsed * 1.7 + marker.phase) * 0.28;
          const pulse = (elapsed * 0.45 + marker.phase * 0.23) % 1;
          marker.ring.scale.setScalar(1 + pulse * 0.45);
          marker.ringMat.opacity = (1 - pulse) * 0.55 + marker.hoverT * 0.25;
          marker.beamMat.opacity = 0.11 + Math.sin(elapsed * 2 + marker.phase) * 0.04;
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

export default function CityMap3D(props: CityMap3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const syncRef = useRef<((lots: Lot[]) => void) | null>(null);
  const unavailableCalled = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handle = mountScene(container, {
      fov: 46,
      background: 0x111110,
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
        ),
    });
    return () => {
      syncRef.current = null;
      handle?.dispose();
    };
  }, []);

  useEffect(() => {
    syncRef.current?.(props.lots);
  }, [props.lots]);

  return (
    <div ref={containerRef} style={wrapperStyle} aria-label="3D map of Bayzo parking decks">
      {!failed && (
        <>
          <div style={chipStyle}>Drag to explore · Select a deck</div>
          <div ref={tooltipRef} style={tooltipStyle} />
        </>
      )}
    </div>
  );
}
