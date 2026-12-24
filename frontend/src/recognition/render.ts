/** Draws ink for a reader. The student's colours, paper and zoom never affect the picture. */

import type { Point } from '../lib/types';
import { boxOf, smooth, union } from './ink';

export interface Look {
  width: number;
  smoothing: boolean;
}

function trace(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  if (points.length < 3) ctx.lineTo(points[points.length - 1][0] + 0.01, points[points.length - 1][1]);
  else {
    for (let i = 1; i < points.length - 1; i += 1) {
      const [x, y] = points[i];
      ctx.quadraticCurveTo(x, y, (x + points[i + 1][0]) / 2, (y + points[i + 1][1]) / 2);
    }
    ctx.lineTo(...points[points.length - 1]);
  }
  ctx.stroke();
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return [c, ctx];
}

const PAD = 40;
const LONGEST = 1400;

/** Black on white, for models that look at pictures. Lines are stacked with clear space between them. */
export function picture(rows: Point[][][], look: Look): string {
  const placed = rows.map((strokes) => {
    const box = boxOf(strokes.flat());
    const scale = Math.min((LONGEST - 2 * PAD) / Math.max(box.w, 1), Math.max(rows.length > 1 ? 0 : 0.5, 120 / Math.max(box.h, 24)), 4);
    return { strokes, box, scale };
  });
  const width = Math.max(200, ...placed.map((p) => p.box.w * p.scale)) + 2 * PAD;
  const height = placed.reduce((s, p) => s + p.box.h * p.scale + (rows.length > 1 ? 70 : 0), 2 * PAD);
  const [c, ctx] = canvas(width, Math.max(height, 200));
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#000';
  let y = rows.length > 1 ? PAD : (c.height - (height - 2 * PAD)) / 2;
  for (const { strokes, box, scale } of placed) {
    ctx.save();
    ctx.translate(PAD - box.x * scale, y - box.y * scale);
    ctx.scale(scale, scale);
    ctx.lineWidth = look.width / scale;
    for (const s of strokes) if (s.length) trace(ctx, look.smoothing ? smooth(s) : s);
    ctx.restore();
    y += box.h * scale + 70;
  }
  return c.toDataURL('image/png');
}

/** White on black at a fixed height, the way the built-in reader was trained. */
export function tensor(strokes: Point[][], width = 3): { pixels: Float32Array; padding: Uint8Array; w: number; h: number } {
  const TALL = 256, CONTENT = 128, EDGE = 6;
  const box = boxOf(strokes.flat());
  const scale = Math.min((CONTENT - 2 * EDGE) / Math.max(box.h, 1), (1024 - 24) / Math.max(box.w, 1), 9);
  const cw = Math.ceil(box.w * scale) + 2 * EDGE, ch = Math.ceil(box.h * scale) + 2 * EDGE;
  const w = Math.min(1024, Math.max(128, Math.ceil((cw + 16) / 64) * 64));
  const [, ctx] = canvas(w, TALL);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, TALL);
  ctx.strokeStyle = '#fff';
  ctx.translate(EDGE - box.x * scale, EDGE - box.y * scale);
  ctx.scale(scale, scale);
  ctx.lineWidth = width / scale;
  for (const s of strokes) if (s.length) trace(ctx, s);
  const { data } = ctx.getImageData(0, 0, w, TALL);
  const pixels = new Float32Array(w * TALL), padding = new Uint8Array(w * TALL);
  for (let i = 0; i < pixels.length; i += 1) {
    pixels[i] = data[i * 4] / 255;
    padding[i] = i % w < cw && Math.floor(i / w) < ch ? 0 : 1;
  }
  return { pixels, padding, w, h: TALL };
}

/** Is there anything in the picture? Catches empty exports before a model is asked to read them. */
export async function hasInk(dataUrl: string): Promise<boolean> {
  const image = await load(dataUrl);
  const [c, ctx] = canvas(Math.min(300, image.width), Math.min(300, image.height));
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(image, 0, 0, c.width, c.height);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let dark = 255, light = 0;
  for (let i = 0; i < data.length; i += 4) {
    dark = Math.min(dark, data[i + 1]);
    light = Math.max(light, data[i + 1]);
  }
  return light - dark > 40;
}

export function load(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("That image couldn't be opened."));
    image.src = dataUrl;
  });
}

/** Photos and screenshots: shrink to a sensible size, grey, and stretch the contrast. */
export async function cleanPhoto(dataUrl: string, enhance: boolean): Promise<string> {
  const image = await load(dataUrl);
  const scale = Math.min(1, LONGEST / Math.max(image.width, image.height));
  const [c, ctx] = canvas(image.width * scale, image.height * scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(image, 0, 0, c.width, c.height);
  if (enhance) {
    const picture = ctx.getImageData(0, 0, c.width, c.height);
    const { data } = picture;
    const counts = new Uint32Array(256);
    for (let i = 0; i < data.length; i += 4) {
      const g = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      counts[g] += 1;
      data[i] = g;
    }
    const cut = (share: number) => {
      let seen = 0;
      return counts.findIndex((n) => (seen += n) >= share * (data.length / 4));
    };
    let lo = cut(0.02), hi = cut(0.6);
    const flip = cut(0.5) < 110; // light writing on a dark board
    if (flip) [lo, hi] = [cut(0.4), cut(0.98)];
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.max(0, Math.min(255, ((data[i] - lo) / Math.max(20, hi - lo)) * 255));
      data[i] = data[i + 1] = data[i + 2] = flip ? 255 - v : v;
    }
    ctx.putImageData(picture, 0, 0);
  }
  return c.toDataURL('image/png');
}

export const boundsOf = (rows: Point[][][]) => union(rows.map((r) => boxOf(r.flat())));
