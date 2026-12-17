import * as THREE from 'three';

/** Shared canvas-label helpers: pill sprites drawn on 2D canvas textures. */

export const LABEL_FONT =
  "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/** Fill (and optionally stroke) a pill inset by `inset` px from the canvas edge. */
export function drawPill(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fill: string,
  stroke?: string,
  inset = 5,
): void {
  roundRectPath(ctx, inset, inset, w - inset * 2, h - inset * 2, (h - inset * 2) / 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
}

/**
 * A billboarded sprite whose texture is a 2D canvas. `redraw` repaints the
 * same texture in place (no new GPU allocation), so live data updates are
 * cheap and leak-free. Call `dispose` when the label is retired for good.
 */
export class CanvasLabel {
  readonly sprite: THREE.Sprite;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private material: THREE.SpriteMaterial;

  constructor(
    pixelWidth: number,
    pixelHeight: number,
    worldWidth: number,
    opts: { depthTest?: boolean; opacity?: number } = {},
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = pixelWidth;
    this.canvas.height = pixelHeight;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2d canvas unavailable');
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      depthTest: opts.depthTest ?? false,
      opacity: opts.opacity ?? 1,
    });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.scale.set(worldWidth, (worldWidth * pixelHeight) / pixelWidth, 1);
    this.sprite.renderOrder = 10;
  }

  redraw(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): void {
    const { width: w, height: h } = this.canvas;
    this.ctx.clearRect(0, 0, w, h);
    draw(this.ctx, w, h);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
  }
}

/**
 * Position a tooltip element offset from the cursor (so it does not cover
 * the label/pin being hovered), flipped to the other side near the right /
 * bottom edges and clamped fully inside the canvas. The element must
 * already contain its text so its measured size is real; callers keep it
 * `position:absolute; pointer-events:none` with a max-width so long names
 * wrap instead of truncating.
 */
export function placeTooltip(
  el: HTMLDivElement,
  x: number,
  y: number,
  canvasWidth: number,
  canvasHeight: number,
): void {
  const margin = 8;
  const gap = 16;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  let left = x + gap;
  if (left + w > canvasWidth - margin) left = x - gap - w;
  let top = y + gap;
  if (top + h > canvasHeight - margin) top = y - gap - h;
  el.style.left = `${Math.min(Math.max(margin, left), Math.max(margin, canvasWidth - w - margin))}px`;
  el.style.top = `${Math.min(Math.max(margin, top), Math.max(margin, canvasHeight - h - margin))}px`;
  el.style.transform = 'none';
  el.style.opacity = '1';
}

/** Plain canvas texture (facades, hatching, glyphs…) with sRGB + repeat wrap. */
export function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d canvas unavailable');
  draw(ctx, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}
