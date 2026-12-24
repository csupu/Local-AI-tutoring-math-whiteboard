/** Works out which pen strokes belong to the same handwritten line. No drawing, no browser APIs. */

import type { Point, Stroke } from '../lib/types';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boxOf(points: Iterable<Point>): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function union(boxes: Box[]): Box {
  return boxOf(boxes.flatMap((b): Point[] => [[b.x, b.y], [b.x + b.w, b.y + b.h]]));
}

const middle = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1] ?? 0;
};

interface Item {
  stroke: Stroke;
  box: Box;
  /** Wide and flat: a minus, part of an equals sign, or a fraction bar. */
  flat: boolean;
  /** Vertical extent used for grouping; thin marks get some height. */
  top: number;
  bottom: number;
}

const gapX = (a: Box, b: Box) => Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
const gapY = (a: Box, b: Box) => Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));

/** Typical height of a written symbol. */
export function symbolHeight(strokes: Stroke[]): number {
  const boxes = strokes.map((s) => boxOf(s.points));
  const tall = boxes.filter((b) => b.h > 0.4 * b.w && b.h > 4).map((b) => b.h);
  return Math.max(12, middle(tall.length ? tall : boxes.map((b) => Math.max(b.h, b.w * 0.5))));
}

export function groupLines(strokes: Stroke[]): Stroke[][] {
  const inked = strokes.filter((s) => s.points.length > 0);
  if (!inked.length) return [];
  const h = symbolHeight(inked);
  const items: Item[] = inked.map((stroke) => {
    const box = boxOf(stroke.points);
    const flat = box.h < 0.35 * h && box.w > 0.3 * h && box.w > 2.2 * box.h;
    const small = box.h < 0.3 * h;
    const cy = box.y + box.h / 2;
    return { stroke, box, flat, top: small ? cy - 0.2 * h : box.y, bottom: small ? cy + 0.2 * h : box.y + box.h };
  });

  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a: number, b: number) => void (parent[find(a)] = find(b));

  const isEquals = (i: number) => items.some((o, j) => {
    const a = items[i].box, b = o.box;
    return j !== i && o.flat && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < 0.7 * h && Math.max(a.w, b.w) < 2.2 * Math.min(a.w, b.w)
      && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 * Math.min(a.w, b.w);
  });
  // A bar with writing close above and below it is a fraction bar.
  const isBar = items.map((it, i) => {
    if (!it.flat || it.box.w < 0.6 * h || isEquals(i)) return false;
    const y = it.box.y + it.box.h / 2;
    const near = (o: Item, gap: number) => {
      const cx = o.box.x + o.box.w / 2;
      return o !== it && cx > it.box.x - 0.1 * h && cx < it.box.x + it.box.w + 0.1 * h && gap > -0.35 * h && gap < 1.0 * h;
    };
    return items.some((o) => o.box.y + o.box.h / 2 < y && near(o, y - o.bottom)) && items.some((o) => o.box.y + o.box.h / 2 > y && near(o, o.top - y));
  });

  // Everything stacked on a fraction bar belongs together.
  items.forEach((it, i) => {
    if (!isBar[i]) return;
    const y = it.box.y + it.box.h / 2;
    items.forEach((o, j) => {
      const cx = o.box.x + o.box.w / 2;
      if (j === i || cx < it.box.x - 0.15 * h || cx > it.box.x + it.box.w + 0.15 * h) return;
      const gap = o.box.y + o.box.h / 2 < y ? y - o.bottom : o.top - y;
      if (gap < 0.8 * h) join(i, j);
    });
  });

  // Symbols that share enough height sit on the same line.
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i], b = items[j];
      const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const least = Math.min(a.bottom - a.top, b.bottom - b.top);
      if (overlap > 0.3 * least && gapX(a.box, b.box) < 4 * h) join(i, j);
    }
  }

  let groups = collect(items, find);

  // Exponents, subscripts, dots and radical parts join the nearest line they touch.
  for (let changed = true; changed && groups.length > 1;) {
    changed = false;
    const order = groups.map((g) => ({ g, box: union(g.map((it) => it.box)) })).sort((a, b) => a.g.length - b.g.length || a.box.h - b.box.h);
    for (const { g, box } of order) {
      const minor = box.h < 0.75 * h || g.every((it) => it.flat || it.box.h < 0.5 * h);
      let best: { g: Item[]; d: number } | null = null;
      for (const other of order) {
        if (other.g === g) continue;
        const dx = gapX(box, other.box), dy = gapY(box, other.box);
        const shared = Math.min(box.y + box.h, other.box.y + other.box.h) - Math.max(box.y, other.box.y);
        const inside = shared > 0.5 * Math.min(box.h, other.box.h) && dx < 5 * h;
        const attached = minor && dx < 0.9 * h && dy < 0.65 * h;
        if (!inside && !attached) continue;
        const d = dx + 3 * dy;
        if (!best || d < best.d) best = { g: other.g, d };
      }
      if (best) {
        const target = best.g;
        groups = groups.filter((x) => x !== g && x !== target).concat([[...target, ...g]]);
        changed = true;
        break;
      }
    }
  }

  return groups
    .map((g) => ({ strokes: g.map((it) => it.stroke), box: union(g.map((it) => it.box)) }))
    .sort((a, b) => {
      // Reading order: top to bottom, and left to right when side by side.
      const shared = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
      return shared > 0.5 * Math.min(a.box.h, b.box.h) ? a.box.x - b.box.x : a.box.y - b.box.y;
    })
    .map((g) => g.strokes);
}

function collect(items: Item[], find: (i: number) => number): Item[][] {
  const groups = new Map<number, Item[]>();
  items.forEach((it, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), it]));
  return [...groups.values()];
}

/** Changes when, and only when, the ink of a line changes. Moving the whole line does not count. */
export function fingerprint(strokes: Stroke[]): string {
  const { x, y } = boxOf(strokes.flatMap((s) => s.points));
  let a = 0x811c9dc5, b = 5381;
  const ordered = strokes.map((s) => s.points.map(([px, py]) => `${Math.round(px - x)},${Math.round(py - y)}`).join(' ')).sort();
  for (const ch of ordered.join('|')) {
    const c = ch.charCodeAt(0);
    a = Math.imul(a ^ c, 0x01000193);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** A dot, a slip of the pen, or nothing worth reading. */
export function isScrap(strokes: Stroke[], h: number): boolean {
  const box = boxOf(strokes.flatMap((s) => s.points));
  return Math.max(box.w, box.h) < Math.max(6, 0.25 * h);
}

/** Remove jitter without rounding off corners: each point moves a little toward its neighbours. */
export function smooth(points: Point[]): Point[] {
  return points.map((p, i) => {
    const a = points[i - 1], b = points[i + 1];
    return a && b ? [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] : p;
  });
}
