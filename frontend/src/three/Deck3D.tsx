import { useEffect, useRef, useState, type CSSProperties } from 'react';
import * as THREE from 'three';
import type { Slot, SlotStatus } from '../types';
import { clamp, mountScene, mulberry32, orbitFitDistance, type HostEnv, type HostScene } from './host';
import { CanvasLabel, drawPill, LABEL_FONT, makeCanvasTexture, placeTooltip } from './labels';
import { OrbitRig } from './orbit';

export interface Deck3DProps {
  slots: Slot[];
  selectedId: number | null;
  onSelectSlot: (slot: Slot) => void;
  onUnavailable?: () => void;
}

const SILVER = 0xa9c6ee;
const GREEN = 0x2fd16b;
const SLAB_TOP = 0.25;
const BAY_W = 2.7;
const BAY_D = 5.4;
const AISLE_W = 6.2;

const STATUS_LABEL: Record<SlotStatus, string> = {
  AVAILABLE: 'Available',
  HELD: 'Held',
  BOOKED: 'Booked',
  OCCUPIED: 'Occupied',
  MAINTENANCE: 'Maintenance',
};
const STATUS_DOT: Record<SlotStatus, string> = {
  AVAILABLE: '#2FD16B',
  HELD: '#a9c6ee',
  BOOKED: '#9A958A',
  OCCUPIED: '#a9c6ee',
  MAINTENANCE: '#77746B',
};
const CAR_COLOURS = [0x8a8f96, 0x5b6b7a, 0x7a4a42, 0x4a5d50, 0xc8c2b4, 0x3c3f45, 0x97794f, 0x6b7a8a];

interface Layout {
  rows: number;
  cols: number;
  slabW: number;
  slabD: number;
  aisleCenters: number[];
  bayPos: { x: number; z: number; facing: number }[];
  /** Bay-grid bounds (outer bay edges) — the framing box, slab may bleed. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const DECK_POLAR = 0.84;
const DECK_AZIMUTH = -0.55;

function computeLayout(count: number): Layout {
  const rows = count <= 6 ? 1 : count <= 30 ? 2 : 4;
  const cols = Math.max(1, Math.ceil(count / rows));
  const marginWest = 3.4;
  const marginEast = 2.2;
  const marginZ = 1.7;
  const aisles = rows === 1 ? 1 : rows / 2;
  const slabW = marginWest + marginEast + cols * BAY_W;
  const slabD = marginZ * 2 + rows * BAY_D + aisles * AISLE_W;

  const rowCenters: number[] = [];
  const aisleCenters: number[] = [];
  let cursor = -slabD / 2 + marginZ;
  for (let r = 0; r < rows; r++) {
    rowCenters.push(cursor + BAY_D / 2);
    cursor += BAY_D;
    if (r % 2 === 0) {
      aisleCenters.push(cursor + AISLE_W / 2);
      cursor += AISLE_W;
    }
  }

  const bayPos: Layout['bayPos'] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = Math.min(cols, count - row * cols);
    const rowOffset = ((cols - inRow) * BAY_W) / 2;
    bayPos.push({
      x: -slabW / 2 + marginWest + rowOffset + BAY_W / 2 + col * BAY_W,
      z: rowCenters[row],
      facing: row % 2 === 0 ? 1 : -1,
    });
  }
  const xs = bayPos.map((b) => b.x);
  const zs = bayPos.map((b) => b.z);
  return {
    rows,
    cols,
    slabW,
    slabD,
    aisleCenters,
    bayPos,
    minX: Math.min(...xs) - BAY_W / 2,
    maxX: Math.max(...xs) + BAY_W / 2,
    minZ: Math.min(...zs) - BAY_D / 2,
    maxZ: Math.max(...zs) + BAY_D / 2,
  };
}

/**
 * Initial camera distance framing the bay grid (+ label height, + a small
 * slab margin) to ~92% of the limiting viewport dimension, computed from
 * the actual canvas aspect/FOV via orbitFitDistance. The previous
 * heuristic (max(slabW*0.92, slabD*1.45), clamped >= 23) ignored aspect:
 * for a typical 6-7 bay floor the depth term forced radius ~30 and the
 * deck sat small in large black margins. Sampling azimuth ahead of the
 * start angle keeps the grid framed through the initial auto-rotate.
 * The slab/entrance ramp beyond the grid may bleed off the near edge —
 * that is what lets the bays themselves fill the canvas.
 */
function fitDistance(layout: Layout, aspect: number, fov: number, azimuth: number, sweep: boolean): number {
  const target = new THREE.Vector3((layout.minX + layout.maxX) / 2, 0.2, (layout.minZ + layout.maxZ) / 2);
  const points: THREE.Vector3[] = [];
  for (const x of [layout.minX - 0.9, layout.maxX + 0.9]) {
    for (const y of [0, 3.1]) {
      for (const z of [layout.minZ - 0.9, layout.maxZ + 0.9]) {
        points.push(new THREE.Vector3(x, y, z));
      }
    }
  }
  let best = 0;
  const steps = sweep ? 6 : 1;
  for (let i = 0; i < steps; i++) {
    best = Math.max(best, orbitFitDistance(points, target, DECK_POLAR, azimuth + i * 0.09, fov, aspect, 0.92));
  }
  return clamp(best, 11, 110);
}

function deckTarget(layout: Layout): THREE.Vector3 {
  return new THREE.Vector3((layout.minX + layout.maxX) / 2, 0.2, (layout.minZ + layout.maxZ) / 2);
}

const wrapperStyle: CSSProperties = {
  position: 'relative',
  width: '100%',
  height: '100%',
  overflow: 'hidden',
  borderRadius: 'inherit',
  background: '#161614',
  fontFamily: 'inherit',
};
const chipStyle: CSSProperties = {
  position: 'absolute',
  left: 12,
  bottom: 12,
  zIndex: 3,
  pointerEvents: 'none',
  background: 'rgba(17,17,17,0.82)',
  color: '#edf1f7',
  border: '1px solid rgba(127,176,232,0.35)',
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
  background: '#0a101c',
  color: '#edf1f7',
  border: '1px solid rgba(127,176,232,0.5)',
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

interface BayView {
  slotId: number;
  group: THREE.Group;
  baseX: number;
  z: number;
  facing: number;
  pad: THREE.Mesh;
  padMat: THREE.MeshStandardMaterial;
  /** Invisible full-cell hit box — the ONLY raycast target for this bay. */
  hit: THREE.Mesh;
  frame: THREE.Mesh;
  frameMat: THREE.MeshBasicMaterial;
  label: CanvasLabel;
  labelKey: string;
  cone: THREE.Group;
  ev: THREE.Group;
  bike: THREE.Sprite;
  vehicle: THREE.Group | null;
  status: SlotStatus;
  baseOpacity: number;
  phase: number;
  hoverT: number;
  shakeStart: number;
}

function drawBayLabel(label: CanvasLabel, slot: Slot, selected: boolean): void {
  label.redraw((ctx, w, h) => {
    if (selected) drawPill(ctx, w, h, '#a9c6ee');
    else drawPill(ctx, w, h, 'rgba(17,17,17,0.9)', 'rgba(244,243,238,0.22)');
    ctx.beginPath();
    ctx.arc(42, h / 2, 16, 0, Math.PI * 2);
    ctx.fillStyle = selected ? '#0a101c' : STATUS_DOT[slot.status];
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = selected ? '#0a101c' : '#edf1f7';
    ctx.font = `700 60px ${LABEL_FONT}`;
    ctx.fillText(slot.code, 74, h / 2 + 2, w - 168);
    if (slot.type !== 'CAR') {
      ctx.textAlign = 'right';
      ctx.font = `700 36px ${LABEL_FONT}`;
      ctx.fillStyle = selected ? '#0a101c' : slot.type === 'EV' ? '#2FD16B' : '#CFCBC0';
      ctx.fillText(slot.type, w - 30, h / 2 + 2);
    }
  });
}

function buildDeck(
  env: HostEnv,
  getProps: () => Deck3DProps,
  tooltipRef: { current: HTMLDivElement | null },
  registerSync: (sync: (slots: Slot[], selectedId: number | null) => void) => void,
): HostScene {
  const { scene, camera, canvas, reducedMotion } = env;
  scene.fog = new THREE.Fog(0x131311, 95, 200);

  scene.add(new THREE.HemisphereLight(0xbccbe0, 0x24211a, 0.85));
  const sun = new THREE.DirectionalLight(0xffe9c0, 2.3);
  sun.position.set(26, 40, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 130;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);

  const rand = mulberry32(987654);
  const groundTexture = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#111110';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.18)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  });
  groundTexture.repeat.set(30, 30);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -SLAB_TOP;
  ground.receiveShadow = true;
  scene.add(ground);

  // --- Shared assets (created once, reused across layout rebuilds) ----------
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const slabTexture = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1A1A17';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.16)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  });
  slabTexture.repeat.set(9, 6);
  const slabMat = new THREE.MeshStandardMaterial({ map: slabTexture, roughness: 1 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x2b2b27, roughness: 1 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3a3a36, roughness: 0.95 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x45453f, roughness: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1a, roughness: 0.9 });
  const silverMat = new THREE.MeshStandardMaterial({
    color: SILVER,
    emissive: 0x6b5200,
    emissiveIntensity: 0.45,
    roughness: 0.6,
  });
  const lightBarMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6 });
  const arrowMat = new THREE.MeshBasicMaterial({
    color: SILVER,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0xf4f3ee,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const bumperMat = new THREE.MeshStandardMaterial({ color: 0x3d3d38, roughness: 1 });

  const padGeo = new THREE.PlaneGeometry(BAY_W - 0.4, BAY_D - 0.55);
  padGeo.rotateX(-Math.PI / 2);
  const frameShape = new THREE.Shape();
  const fw = (BAY_W - 0.16) / 2;
  const fd = (BAY_D - 0.28) / 2;
  frameShape.moveTo(-fw, -fd);
  frameShape.lineTo(fw, -fd);
  frameShape.lineTo(fw, fd);
  frameShape.lineTo(-fw, fd);
  frameShape.closePath();
  const frameHole = new THREE.Path();
  const hw = fw - 0.1;
  const hd = fd - 0.1;
  frameHole.moveTo(-hw, -hd);
  frameHole.lineTo(-hw, hd);
  frameHole.lineTo(hw, hd);
  frameHole.lineTo(hw, -hd);
  frameHole.closePath();
  frameShape.holes.push(frameHole);
  const frameGeo = new THREE.ShapeGeometry(frameShape);
  frameGeo.rotateX(-Math.PI / 2);
  // Picking geometry: one invisible box per bay covering the FULL bay cell
  // (BAY_W x BAY_D, the exact grid pitch) raised to just below car-roof
  // height. Raycasting only these — never pads (smaller than the cell,
  // leaving dead gaps), frame rings, vehicle meshes or label sprites —
  // means the bay under the cursor is always the bay whose cell footprint
  // the cursor is over, and clicking a bay's floating label still lands
  // in that bay's box (label sits over the aisle half of the cell).
  const hitGeo = new THREE.BoxGeometry(BAY_W, 1.25, BAY_D);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(-0.95, -0.27);
  arrowShape.lineTo(0.25, -0.27);
  arrowShape.lineTo(0.25, -0.62);
  arrowShape.lineTo(1.1, 0);
  arrowShape.lineTo(0.25, 0.62);
  arrowShape.lineTo(0.25, 0.27);
  arrowShape.lineTo(-0.95, 0.27);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI / 2);

  const hatchTexture = makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#232320';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(127,176,232,0.32)';
    ctx.lineWidth = 11;
    for (let x = -h; x < w + h; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, h + 4);
      ctx.lineTo(x + h, -4);
      ctx.stroke();
    }
  });
  hatchTexture.repeat.set(2, 3);

  const boltTexture = makeCanvasTexture(128, 128, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(74, 6);
    ctx.lineTo(32, 72);
    ctx.lineTo(58, 72);
    ctx.lineTo(46, 122);
    ctx.lineTo(98, 50);
    ctx.lineTo(68, 50);
    ctx.closePath();
    ctx.fillStyle = '#2FD16B';
    ctx.fill();
    ctx.strokeStyle = 'rgba(17,17,17,0.85)';
    ctx.lineWidth = 5;
    ctx.stroke();
  });
  boltTexture.wrapS = THREE.ClampToEdgeWrapping;
  boltTexture.wrapT = THREE.ClampToEdgeWrapping;
  const boltMat = new THREE.SpriteMaterial({ map: boltTexture, transparent: true, depthTest: false });

  const bikeTexture = makeCanvasTexture(176, 120, (ctx) => {
    ctx.strokeStyle = '#edf1f7';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(42, 84, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(134, 84, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(42, 84);
    ctx.lineTo(78, 46);
    ctx.lineTo(134, 84);
    ctx.moveTo(78, 46);
    ctx.lineTo(108, 46);
    ctx.lineTo(134, 84);
    ctx.moveTo(66, 38);
    ctx.lineTo(90, 38);
    ctx.moveTo(134, 84);
    ctx.lineTo(120, 40);
    ctx.lineTo(136, 34);
    ctx.stroke();
  });
  bikeTexture.wrapS = THREE.ClampToEdgeWrapping;
  bikeTexture.wrapT = THREE.ClampToEdgeWrapping;
  const bikeMat = new THREE.SpriteMaterial({ map: bikeTexture, transparent: true, depthTest: false });

  // Cars: extruded side profile + glass cabin + cylinder wheels.
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.05, 0.3);
  bodyShape.lineTo(-2.08, 0.64);
  bodyShape.quadraticCurveTo(-2.06, 0.8, -1.82, 0.82);
  bodyShape.lineTo(0.85, 0.84);
  bodyShape.quadraticCurveTo(1.7, 0.8, 2.02, 0.6);
  bodyShape.quadraticCurveTo(2.14, 0.5, 2.08, 0.3);
  bodyShape.closePath();
  const carBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 1.58,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.09,
    bevelSegments: 2,
    curveSegments: 10,
  });
  carBodyGeo.translate(0, 0, -0.79);
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.08, 0.82);
  cabinShape.quadraticCurveTo(-0.72, 1.3, -0.34, 1.34);
  cabinShape.lineTo(0.42, 1.34);
  cabinShape.quadraticCurveTo(0.86, 1.3, 1.08, 0.84);
  cabinShape.closePath();
  const carCabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.4,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.07,
    bevelSegments: 2,
    curveSegments: 10,
  });
  carCabinGeo.translate(0, 0, -0.7);
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 18);
  wheelGeo.rotateX(Math.PI / 2);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.25, metalness: 0.2 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 1 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0x443c22,
    emissive: 0xffe9a8,
    emissiveIntensity: 1.1,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x3d1610,
    emissive: 0xe4572e,
    emissiveIntensity: 0.9,
  });
  const carMats = new Map<number, THREE.MeshStandardMaterial>();
  const carMatFor = (colour: number) => {
    let mat = carMats.get(colour);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.45, metalness: 0.25 });
      carMats.set(colour, mat);
    }
    return mat;
  };

  const buildCar = (seedId: number, ev: boolean): THREE.Group => {
    const r = mulberry32((seedId * 2654435761) >>> 0);
    const colour = ev && r() > 0.5 ? 0x3f6b5e : CAR_COLOURS[Math.floor(r() * CAR_COLOURS.length)];
    const car = new THREE.Group();
    const body = new THREE.Mesh(carBodyGeo, carMatFor(colour));
    body.castShadow = true;
    car.add(body);
    const cabin = new THREE.Mesh(carCabinGeo, glassMat);
    cabin.castShadow = true;
    car.add(cabin);
    for (const wx of [-1.32, 1.32]) {
      for (const wz of [-0.8, 0.8]) {
        const wheel = new THREE.Mesh(wheelGeo, tyreMat);
        wheel.position.set(wx, 0.34, wz);
        car.add(wheel);
      }
    }
    const head = new THREE.Mesh(unitBox, headMat);
    head.scale.set(0.07, 0.13, 1.25);
    head.position.set(2.08, 0.6, 0);
    car.add(head);
    const tail = new THREE.Mesh(unitBox, tailMat);
    tail.scale.set(0.07, 0.12, 1.25);
    tail.position.set(-2.08, 0.64, 0);
    car.add(tail);
    return car;
  };

  const bikeWheelGeo = new THREE.TorusGeometry(0.32, 0.05, 8, 20);
  const buildBike = (seedId: number): THREE.Group => {
    const r = mulberry32((seedId * 40503) >>> 0);
    const colour = CAR_COLOURS[Math.floor(r() * CAR_COLOURS.length)];
    const bike = new THREE.Group();
    for (const wx of [-0.58, 0.58]) {
      const wheel = new THREE.Mesh(bikeWheelGeo, tyreMat);
      wheel.position.set(wx, 0.32, 0);
      bike.add(wheel);
    }
    const tank = new THREE.Mesh(unitBox, carMatFor(colour));
    tank.scale.set(0.78, 0.3, 0.34);
    tank.position.set(0.02, 0.58, 0);
    tank.castShadow = true;
    bike.add(tank);
    const seat = new THREE.Mesh(unitBox, darkMat);
    seat.scale.set(0.55, 0.1, 0.3);
    seat.position.set(-0.42, 0.72, 0);
    bike.add(seat);
    const bars = new THREE.Mesh(unitBox, darkMat);
    bars.scale.set(0.08, 0.08, 0.62);
    bars.position.set(0.52, 0.92, 0);
    bike.add(bars);
    return bike;
  };

  const coneGeo = new THREE.ConeGeometry(0.34, 0.85, 20);
  const coneBandGeo = new THREE.CylinderGeometry(0.2, 0.26, 0.18, 20);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xe86a2a, roughness: 0.7 });
  const coneBandMat = new THREE.MeshStandardMaterial({ color: 0xf4f3ee, roughness: 0.7 });
  const buildCone = (): THREE.Group => {
    const group = new THREE.Group();
    const base = new THREE.Mesh(unitBox, coneMat);
    base.scale.set(0.64, 0.07, 0.64);
    base.position.y = 0.035;
    group.add(base);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.y = 0.49;
    cone.castShadow = true;
    group.add(cone);
    const band = new THREE.Mesh(coneBandGeo, coneBandMat);
    band.position.y = 0.5;
    group.add(band);
    return group;
  };

  const evPostGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.05, 10);
  const evGlowMat = new THREE.MeshStandardMaterial({
    color: 0x0e2e1a,
    emissive: GREEN,
    emissiveIntensity: 1.4,
  });
  const buildEvPost = (): THREE.Group => {
    const group = new THREE.Group();
    const post = new THREE.Mesh(evPostGeo, darkMat);
    post.position.y = 0.52;
    group.add(post);
    const head = new THREE.Mesh(unitBox, darkMat);
    head.scale.set(0.36, 0.48, 0.18);
    head.position.y = 1.18;
    head.castShadow = true;
    group.add(head);
    const glowStrip = new THREE.Mesh(unitBox, evGlowMat);
    glowStrip.scale.set(0.38, 0.09, 0.2);
    glowStrip.position.y = 1.34;
    group.add(glowStrip);
    const bolt = new THREE.Sprite(boltMat);
    bolt.scale.set(0.62, 0.62, 1);
    bolt.position.y = 1.95;
    bolt.renderOrder = 9;
    group.add(bolt);
    return group;
  };

  // Selected-bay indicator: floating pin + pulsing ring, moved between bays.
  const pinShape = new THREE.Shape();
  pinShape.moveTo(0, -1.05);
  pinShape.bezierCurveTo(0.44, -0.44, 0.55, -0.04, 0.55, 0.34);
  pinShape.bezierCurveTo(0.55, 0.77, 0.31, 1.04, 0, 1.04);
  pinShape.bezierCurveTo(-0.31, 1.04, -0.55, 0.77, -0.55, 0.34);
  pinShape.bezierCurveTo(-0.55, -0.04, -0.44, -0.44, 0, -1.05);
  const pinHole = new THREE.Path();
  pinHole.absarc(0, 0.4, 0.24, 0, Math.PI * 2, true);
  pinShape.holes.push(pinHole);
  const pinGeo = new THREE.ExtrudeGeometry(pinShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
    curveSegments: 20,
  });
  pinGeo.translate(0, 0, -0.14);
  const selectedGroup = new THREE.Group();
  const selectedPin = new THREE.Group();
  const selectedPinMesh = new THREE.Mesh(pinGeo, silverMat);
  selectedPinMesh.castShadow = true;
  selectedPin.add(selectedPinMesh);
  selectedPin.position.y = 2.75;
  selectedGroup.add(selectedPin);
  const selectedRingGeo = new THREE.RingGeometry(1.02, 1.2, 40);
  selectedRingGeo.rotateX(-Math.PI / 2);
  const selectedRingMat = new THREE.MeshBasicMaterial({
    color: SILVER,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const selectedRing = new THREE.Mesh(selectedRingGeo, selectedRingMat);
  selectedRing.position.y = 0.2;
  selectedRing.renderOrder = 3;
  selectedGroup.add(selectedRing);
  selectedGroup.visible = false;
  scene.add(selectedGroup);
  const selectedTarget = new THREE.Vector3();
  let selectedPlaced = false;

  // --- Deck state -------------------------------------------------------------
  let deckGroup: THREE.Group | null = null;
  let bays: BayView[] = [];
  let hitList: THREE.Object3D[] = [];
  let layout: Layout | null = null;
  let disposables: { dispose: () => void }[] = [];
  let hoveredId: number | null = null;
  let tooltipUntil = 0;
  let viewAspect = 1.6;
  let viewFov = 46;

  const box = (
    parent: THREE.Object3D,
    mat: THREE.Material,
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    shadow = false,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(unitBox, mat);
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    if (shadow) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    parent.add(mesh);
    return mesh;
  };

  const buildEnvironment = (group: THREE.Group, lay: Layout) => {
    const { slabW, slabD } = lay;
    const slab = box(group, slabMat, slabW, SLAB_TOP * 2, slabD, 0, 0, 0);
    slab.receiveShadow = true;
    // Yellow edge trim around the slab top.
    box(group, silverMat, slabW, 0.07, 0.16, 0, SLAB_TOP + 0.01, -slabD / 2 + 0.08);
    box(group, silverMat, slabW, 0.07, 0.16, 0, SLAB_TOP + 0.01, slabD / 2 - 0.08);
    box(group, silverMat, 0.16, 0.07, slabD, -slabW / 2 + 0.08, SLAB_TOP + 0.01, 0);
    box(group, silverMat, 0.16, 0.07, slabD, slabW / 2 - 0.08, SLAB_TOP + 0.01, 0);

    // Perimeter low walls (west wall leaves a gap at each aisle = entrance).
    const wall = (len: number, x: number, z: number, rotY: number) => {
      const w = box(group, concreteMat, len, 1.05, 0.35, x, SLAB_TOP + 0.525, z, true);
      w.rotation.y = rotY;
      const cap = box(group, trimMat, len, 0.09, 0.47, x, SLAB_TOP + 1.1, z);
      cap.rotation.y = rotY;
    };
    wall(slabW, 0, -slabD / 2 + 0.18, 0);
    wall(slabW, 0, slabD / 2 - 0.18, 0);
    wall(slabD, slabW / 2 - 0.18, 0, Math.PI / 2);
    const gaps = lay.aisleCenters
      .map((c) => [c - AISLE_W / 2, c + AISLE_W / 2] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    let zCursor = -slabD / 2;
    const westSegments: [number, number][] = [];
    for (const [g0, g1] of gaps) {
      if (g0 > zCursor) westSegments.push([zCursor, g0]);
      zCursor = Math.max(zCursor, g1);
    }
    if (zCursor < slabD / 2) westSegments.push([zCursor, slabD / 2]);
    for (const [z0, z1] of westSegments) {
      if (z1 - z0 > 0.4) wall(z1 - z0, -slabW / 2 + 0.18, (z0 + z1) / 2, Math.PI / 2);
    }

    // Pillars along bay head lines, every four bays.
    const seenPillar = new Set<string>();
    lay.bayPos.forEach((pos, i) => {
      if (i % lay.cols % 4 !== 0) return;
      const headZ = pos.z - pos.facing * (BAY_D / 2 - 0.35);
      const px = pos.x - BAY_W / 2;
      const key = `${px.toFixed(1)},${headZ.toFixed(1)}`;
      if (seenPillar.has(key)) return;
      seenPillar.add(key);
      box(group, pillarMat, 0.52, 3.6, 0.52, px, SLAB_TOP + 1.8, headZ, true);
      box(group, silverMat, 0.58, 0.55, 0.58, px, SLAB_TOP + 0.28, headZ);
    });

    // Aisle paint: edge lines + direction arrows, ceiling light strips.
    for (const aisleZ of lay.aisleCenters) {
      for (const side of [-1, 1]) {
        const line = box(
          group,
          lineMat,
          slabW - 5.5,
          0.02,
          0.13,
          0.4,
          SLAB_TOP + 0.015,
          aisleZ + side * (AISLE_W / 2 - 0.3),
        );
        line.renderOrder = 1;
      }
      for (let x = -slabW / 2 + 4.6; x < slabW / 2 - 2.4; x += 9) {
        const arrow = new THREE.Mesh(arrowGeo, arrowMat);
        arrow.position.set(x, SLAB_TOP + 0.02, aisleZ);
        arrow.renderOrder = 1;
        group.add(arrow);
      }
      for (let x = -slabW / 2 + 4.4; x < slabW / 2 - 3.4; x += 6.6) {
        box(group, lightBarMat, 4.2, 0.09, 0.36, x, SLAB_TOP + 3.95, aisleZ);
        box(group, darkMat, 0.07, 0.85, 0.07, x, SLAB_TOP + 4.4, aisleZ);
      }
    }

    // Entrance arch + ramp at the west end of each aisle.
    for (const aisleZ of lay.aisleCenters) {
      for (const side of [-1, 1]) {
        const pz = aisleZ + side * (AISLE_W / 2 - 0.28);
        box(group, pillarMat, 0.48, 3.3, 0.48, -slabW / 2 + 0.12, SLAB_TOP + 1.65, pz, true);
        box(group, silverMat, 0.54, 0.55, 0.54, -slabW / 2 + 0.12, SLAB_TOP + 0.28, pz);
      }
      box(group, darkMat, 0.48, 0.52, AISLE_W + 0.5, -slabW / 2 + 0.12, SLAB_TOP + 3.38, aisleZ, true);
      box(group, silverMat, 0.52, 0.1, AISLE_W + 0.5, -slabW / 2 + 0.12, SLAB_TOP + 3.08, aisleZ);
      const sign = new CanvasLabel(560, 128, 5.6);
      sign.sprite.position.set(-slabW / 2 - 0.15, SLAB_TOP + 4.35, aisleZ);
      sign.redraw((ctx, w, h) => {
        drawPill(ctx, w, h, '#a9c6ee');
        ctx.fillStyle = '#0a101c';
        ctx.font = `800 66px ${LABEL_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ENTRANCE', w / 2, h / 2 + 3);
      });
      group.add(sign.sprite);
      disposables.push(sign);

      const ramp = new THREE.Group();
      ramp.position.set(-slabW / 2 - 3.3, -0.06, aisleZ);
      ramp.rotation.z = 0.071;
      const rampSlab = box(ramp, slabMat, 7, 0.28, AISLE_W - 1.1, 0, 0, 0);
      rampSlab.receiveShadow = true;
      for (const side of [-1, 1]) {
        box(ramp, silverMat, 7, 0.06, 0.2, 0, 0.17, side * (AISLE_W / 2 - 0.75));
      }
      group.add(ramp);
    }
  };

  const applyBayStyle = (bay: BayView, slot: Slot, selected: boolean) => {
    bay.slotId = slot.id;
    bay.status = slot.status;
    // Mapping sanity: bay i is built from slots[i] (position, label text
    // and hit box all derive from that one slot), and the hit box id is
    // re-stamped on EVERY sync. Previously pad/frame ids were stamped
    // only at build time, so switching floors at the same bay count left
    // them pointing at the previous floor's slot ids.
    bay.hit.userData.slotId = slot.id;
    bay.pad.userData.slotId = slot.id;
    bay.frame.userData.slotId = slot.id;
    bay.cone.visible = slot.status === 'MAINTENANCE';
    bay.ev.visible = slot.type === 'EV';
    bay.bike.visible = slot.type === 'BIKE';
    bay.pad.scale.x = slot.type === 'BIKE' ? 0.55 : 1;
    bay.frame.scale.x = slot.type === 'BIKE' ? 0.62 : 1;

    const hatch = slot.status === 'MAINTENANCE' && !selected;
    const wantMap = hatch ? hatchTexture : null;
    if (bay.padMat.map !== wantMap) {
      bay.padMat.map = wantMap;
      bay.padMat.needsUpdate = true;
    }

    if (selected) {
      bay.padMat.color.setHex(0x111111);
      bay.padMat.emissive.setHex(0x000000);
      bay.baseOpacity = 1;
      bay.frameMat.color.setHex(SILVER);
      bay.pad.position.y = 0.15;
      bay.frame.position.y = 0.17;
    } else {
      bay.pad.position.y = 0.03;
      bay.frame.position.y = 0.045;
      switch (slot.status) {
        case 'AVAILABLE':
          bay.padMat.color.setHex(GREEN);
          bay.padMat.emissive.setHex(GREEN);
          bay.padMat.emissiveIntensity = 0.38;
          bay.baseOpacity = 0.26;
          bay.frameMat.color.setHex(GREEN);
          break;
        case 'HELD':
          bay.padMat.color.setHex(SILVER);
          bay.padMat.emissive.setHex(SILVER);
          bay.padMat.emissiveIntensity = 0.4;
          bay.baseOpacity = 0.3;
          bay.frameMat.color.setHex(SILVER);
          break;
        case 'BOOKED':
          bay.padMat.color.setHex(0x3a3833);
          bay.padMat.emissive.setHex(0x000000);
          bay.baseOpacity = 0.9;
          bay.frameMat.color.setHex(0x6e6a60);
          break;
        case 'OCCUPIED':
          bay.padMat.color.setHex(0x4a2e28);
          bay.padMat.emissive.setHex(0x000000);
          bay.baseOpacity = 0.92;
          bay.frameMat.color.setHex(0xc96a4e);
          break;
        case 'MAINTENANCE':
          bay.padMat.color.setHex(0xffffff);
          bay.padMat.emissive.setHex(0x000000);
          bay.baseOpacity = 1;
          bay.frameMat.color.setHex(0x55534c);
          break;
      }
    }
    bay.padMat.opacity = bay.baseOpacity;

    const needsVehicle = slot.status === 'BOOKED' || slot.status === 'OCCUPIED';
    if (needsVehicle && !bay.vehicle) {
      const vehicle = slot.type === 'BIKE' ? buildBike(slot.id) : buildCar(slot.id, slot.type === 'EV');
      const r = mulberry32((slot.id * 97 + 13) >>> 0);
      vehicle.position.set((r() - 0.5) * 0.16, 0, (r() - 0.5) * 0.3);
      vehicle.rotation.y = bay.facing * (Math.PI / 2) + (r() - 0.5) * 0.045;
      bay.group.add(vehicle);
      bay.vehicle = vehicle;
    } else if (!needsVehicle && bay.vehicle) {
      bay.group.remove(bay.vehicle);
      bay.vehicle = null;
    }

    const labelKey = `${slot.id}|${slot.code}|${slot.status}|${slot.type}|${selected}`;
    if (bay.labelKey !== labelKey) {
      bay.labelKey = labelKey;
      drawBayLabel(bay.label, slot, selected);
    }
  };

  const rebuildHitList = () => {
    // Hit boxes only — see hitGeo comment. Hover and tap share pick(), so
    // the highlighted bay is always the bay a tap would select.
    hitList = bays.map((bay) => bay.hit);
  };

  const teardownDeck = () => {
    if (deckGroup) scene.remove(deckGroup);
    disposables.forEach((d) => d.dispose());
    disposables = [];
    deckGroup = null;
    bays = [];
    hitList = [];
    hoveredId = null;
  };

  const sync = (slots: Slot[], selectedId: number | null) => {
    if (!layout || slots.length !== bays.length) {
      teardownDeck();
      layout = computeLayout(Math.max(1, slots.length));
      deckGroup = new THREE.Group();
      scene.add(deckGroup);
      buildEnvironment(deckGroup, layout);
      const shadowExtent = Math.max(layout.slabW, layout.slabD) * 0.64;
      sun.shadow.camera.left = -shadowExtent;
      sun.shadow.camera.right = shadowExtent;
      sun.shadow.camera.top = shadowExtent;
      sun.shadow.camera.bottom = -shadowExtent;
      sun.shadow.camera.updateProjectionMatrix();
      // New layout (first mount / floor switch): reframe on the bay grid.
      // Same-count live updates skip this branch, so they never move the
      // camera or rebuild the scene.
      const fit = fitDistance(layout, viewAspect, viewFov, rig.goalAzimuth, !rig.hasInteracted);
      rig.setTarget(deckTarget(layout));
      rig.setRadiusLimits(9, Math.max(60, fit * 1.9));
      rig.setRadius(fit);

      bays = slots.map((slot, i) => {
        const pos = layout!.bayPos[i];
        const group = new THREE.Group();
        group.position.set(pos.x, SLAB_TOP, pos.z);
        deckGroup!.add(group);

        const padMat = new THREE.MeshStandardMaterial({
          transparent: true,
          roughness: 0.9,
          depthWrite: false,
        });
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.position.y = 0.03;
        pad.renderOrder = 1;
        pad.receiveShadow = true;
        group.add(pad);

        const frameMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false });
        const frame = new THREE.Mesh(frameGeo, frameMat);
        frame.position.y = 0.045;
        frame.renderOrder = 2;
        group.add(frame);

        const hit = new THREE.Mesh(hitGeo, hitMat);
        hit.position.y = 0.625;
        hit.userData.slotId = slot.id;
        group.add(hit);

        const bumper = new THREE.Mesh(unitBox, bumperMat);
        bumper.scale.set(1.7, 0.22, 0.28);
        bumper.position.set(0, 0.11, -pos.facing * (BAY_D / 2 - 0.55));
        group.add(bumper);

        // Larger label, raised clear of car roofs (1.41) and shifted over
        // the aisle half of the cell: readable at the fitted distance,
        // not hidden behind the bay's own car, and a click on the label
        // ray still lands inside this bay's hit box.
        const labelWidth = layout!.cols <= 6 ? 3.05 : layout!.cols <= 9 ? 2.9 : layout!.cols <= 12 ? 2.75 : 2.55;
        const label = new CanvasLabel(320, 104, labelWidth);
        label.sprite.position.set(0, 2.3, pos.facing * 0.55);
        group.add(label.sprite);

        const cone = buildCone();
        cone.position.set(0.45, 0, pos.facing * 0.7);
        cone.visible = false;
        group.add(cone);

        const ev = buildEvPost();
        ev.position.set(BAY_W / 2 - 0.42, 0, -pos.facing * (BAY_D / 2 - 0.62));
        ev.visible = false;
        group.add(ev);

        const bike = new THREE.Sprite(bikeMat);
        bike.scale.set(1.3, 0.89, 1);
        bike.position.set(0, 1.05, -pos.facing * 1.8);
        bike.renderOrder = 9;
        bike.visible = false;
        group.add(bike);

        pad.userData.slotId = slot.id;
        frame.userData.slotId = slot.id;

        const bay: BayView = {
          slotId: slot.id,
          group,
          baseX: pos.x,
          z: pos.z,
          facing: pos.facing,
          pad,
          padMat,
          hit,
          frame,
          frameMat,
          label,
          labelKey: '',
          cone,
          ev,
          bike,
          vehicle: null,
          status: slot.status,
          baseOpacity: 0.3,
          phase: i * 0.9,
          hoverT: 0,
          shakeStart: -Infinity,
        };
        disposables.push(label, padMat, frameMat);
        return bay;
      });
    }

    slots.forEach((slot, i) => {
      const bay = bays[i];
      if (bay) applyBayStyle(bay, slot, slot.id === selectedId);
    });
    rebuildHitList();

    const selectedBay = bays.find((b) => b.slotId === selectedId);
    if (selectedBay) {
      selectedTarget.set(selectedBay.baseX, SLAB_TOP, selectedBay.z);
      if (!selectedPlaced) {
        selectedGroup.position.copy(selectedTarget);
        selectedPlaced = true;
      }
      selectedGroup.visible = true;
    } else {
      selectedGroup.visible = false;
      selectedPlaced = false;
    }
  };

  // --- Interaction ------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  raycaster.camera = camera;
  const ndc = new THREE.Vector2();
  const pick = (x: number, y: number): number | null => {
    // x/y are CSS px relative to the canvas bounding rect (orbit relPos);
    // divide by that same rect — not clientWidth/device pixels — so NDC
    // stays exact under borders, transforms or devicePixelRatio != 1.
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(hitList, false);
    const id = hits[0]?.object.userData.slotId;
    return typeof id === 'number' ? id : null;
  };

  const hideTooltip = () => {
    const el = tooltipRef.current;
    if (el) el.style.opacity = '0';
  };
  const showTooltip = (x: number, y: number, slot: Slot) => {
    const el = tooltipRef.current;
    if (!el) return;
    const typeText = slot.type === 'CAR' ? '' : ` · ${slot.type}`;
    const hint = slot.status === 'AVAILABLE' ? '\nTap to select' : '';
    el.textContent = `${slot.code} — ${STATUS_LABEL[slot.status]}${typeText}${hint}`;
    const rect = canvas.getBoundingClientRect();
    placeTooltip(el, x, y, rect.width || 320, rect.height || 240);
  };

  const initialLayout = computeLayout(Math.max(1, getProps().slots.length));
  const initialFit = fitDistance(initialLayout, viewAspect, viewFov, DECK_AZIMUTH, true);
  const rig = new OrbitRig(camera, {
    target: deckTarget(initialLayout),
    radius: initialFit,
    minRadius: 9,
    maxRadius: Math.max(60, initialFit * 1.9),
    azimuth: DECK_AZIMUTH,
    polar: DECK_POLAR,
    minPolar: 0.38,
    maxPolar: 1.24,
    autoRotateSpeed: 0.1,
    autoRotateUntilInteract: true,
    reducedMotion,
    onTap: (x, y) => {
      const id = pick(x, y);
      if (id === null) return;
      const slot = getProps().slots.find((s) => s.id === id);
      if (!slot) return;
      if (slot.status === 'AVAILABLE') {
        getProps().onSelectSlot(slot);
      } else {
        const bay = bays.find((b) => b.slotId === id);
        if (bay && !reducedMotion) bay.shakeStart = performance.now();
        showTooltip(x, y, slot);
        tooltipUntil = performance.now() + 1500;
      }
    },
    onHover: (x, y) => {
      const id = pick(x, y);
      hoveredId = id;
      const slot = id !== null ? getProps().slots.find((s) => s.id === id) : undefined;
      canvas.style.cursor = slot?.status === 'AVAILABLE' ? 'pointer' : 'grab';
      if (slot) showTooltip(x, y, slot);
      else if (performance.now() > tooltipUntil) hideTooltip();
    },
    onHoverLeave: () => {
      hoveredId = null;
      if (performance.now() > tooltipUntil) hideTooltip();
    },
  });
  rig.attach(canvas);

  registerSync(sync);
  sync(getProps().slots, getProps().selectedId);

  return {
    update: (dt, elapsed) => {
      rig.update(dt);
      const now = performance.now();
      if (tooltipUntil && now > tooltipUntil && hoveredId === null) {
        hideTooltip();
        tooltipUntil = 0;
      }
      for (const bay of bays) {
        const hoverTarget = bay.slotId === hoveredId && bay.status === 'AVAILABLE' ? 1 : 0;
        bay.hoverT += (hoverTarget - bay.hoverT) * Math.min(1, dt * 12);
        let opacity = bay.baseOpacity + bay.hoverT * 0.2;
        if (bay.status === 'HELD' && !reducedMotion) {
          opacity = 0.3 + Math.sin(elapsed * 3.4 + bay.phase) * 0.15;
        }
        bay.padMat.opacity = clamp(opacity, 0.05, 1);
        const frameScale = (bay.bike.visible ? 0.62 : 1) * (1 + bay.hoverT * 0.05);
        bay.frame.scale.x = frameScale;

        const shakeAge = (now - bay.shakeStart) / 1000;
        if (shakeAge < 0.4) {
          bay.group.position.x =
            bay.baseX + Math.sin(shakeAge * 46) * 0.1 * (1 - shakeAge / 0.4);
        } else if (bay.group.position.x !== bay.baseX) {
          bay.group.position.x = bay.baseX;
        }
      }
      if (selectedGroup.visible) {
        selectedGroup.position.lerp(selectedTarget, Math.min(1, dt * 8));
        selectedPin.rotation.y = rig.currentAzimuth;
        if (reducedMotion) {
          selectedPin.position.y = 2.75;
          selectedRing.scale.setScalar(1);
          selectedRingMat.opacity = 0.75;
        } else {
          selectedPin.position.y = 2.75 + Math.sin(elapsed * 2.2) * 0.16;
          const pulse = (elapsed * 0.7) % 1;
          selectedRing.scale.setScalar(1 + pulse * 0.5);
          selectedRingMat.opacity = (1 - pulse) * 0.85;
        }
      }
    },
    resize: (width, height) => {
      const aspect = width / Math.max(1, height);
      viewAspect = aspect;
      viewFov = aspect < 1 ? 55 : 46;
      camera.fov = viewFov;
      camera.updateProjectionMatrix();
      if (!rig.hasInteracted && layout) {
        rig.setRadius(fitDistance(layout, aspect, viewFov, rig.goalAzimuth, true));
      }
    },
    dispose: () => {
      rig.detach();
      teardownDeck();
      carMats.forEach((mat) => mat.dispose());
      carMats.clear();
      boltMat.dispose();
      bikeMat.dispose();
      boltTexture.dispose();
      bikeTexture.dispose();
      hatchTexture.dispose();
    },
  };
}

export default function Deck3D(props: Deck3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const syncRef = useRef<((slots: Slot[], selectedId: number | null) => void) | null>(null);
  const unavailableCalled = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handle = mountScene(container, {
      fov: 46,
      background: 0x131311,
      onUnavailable: () => {
        if (!unavailableCalled.current) {
          unavailableCalled.current = true;
          propsRef.current.onUnavailable?.();
        }
        setFailed(true);
      },
      build: (env) =>
        buildDeck(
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
    syncRef.current?.(props.slots, props.selectedId);
  }, [props.slots, props.selectedId]);

  return (
    <div ref={containerRef} style={wrapperStyle} aria-label="3D view of parking bays">
      {!failed && (
        <>
          <div style={chipStyle}>Drag to explore · Tap a bay</div>
          <div ref={tooltipRef} style={tooltipStyle} />
        </>
      )}
    </div>
  );
}
