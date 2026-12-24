/** Turns checked drawing instructions into shapes, beside the student's work and never on top of it. */

import { Box, createShapeId, toRichText, type Editor, type TLShapeId, type TLShapePartial } from 'tldraw';
import { math } from '../lib/math';
import type { Line } from '../lib/types';
import type { DemoItem, Pt, Shape } from '../tutor/demo';
import { measure, type Ink, type Mark } from './shapes';

const CURVES: Ink[] = ['blue', 'red', 'green', 'amber'];

const niceStep = (span: number) => {
  const raw = span / 8, power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
};
const tidy = (n: number) => String(Number(n.toFixed(6)));

/** Axes, tick labels and curves. Every point of a curve is computed by SymPy. */
export async function graph(item: Extract<DemoItem, { do: 'graph' }>): Promise<{ w: number; h: number; marks: Mark[] }> {
  const W = 440, H = 340, P = 26;
  const [x0, x1] = item.x;
  const curves = await Promise.all(item.curves.map((expr) => math('sample', { expr, min: x0, max: x1, count: 240 })));
  const values = [...curves.flatMap((c) => c.points.map((p) => p[1]).filter((v) => v !== null)), ...(item.points ?? []).map((p) => p.at[1])].sort((a, b) => a - b);
  // Steep curves would flatten everything else, so the outer tenth may leave the frame.
  let [y0, y1] = item.y ?? [Math.min(0, values[Math.floor(values.length * 0.1)] ?? -10), Math.max(0, values[Math.floor(values.length * 0.9)] ?? 10)];
  if (y1 - y0 < 1e-6) [y0, y1] = [y0 - 1, y1 + 1];
  if (!item.y) [y0, y1] = [y0 - 0.08 * (y1 - y0), y1 + 0.08 * (y1 - y0)];
  const px = (x: number) => P + ((x - x0) / (x1 - x0)) * (W - 2 * P);
  const py = (y: number) => H - P - ((y - y0) / (y1 - y0)) * (H - 2 * P);
  const axisX = Math.min(Math.max(px(0), P), W - P), axisY = Math.min(Math.max(py(0), P), H - P);
  const marks: Mark[] = [];
  for (const [step, lo, hi, across] of [[niceStep(x1 - x0), x0, x1, true], [niceStep(y1 - y0), y0, y1, false]] as const) {
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
      if (Math.abs(v) < step / 2) continue;
      marks.push(across
        ? { k: 'path', pts: [[px(v), axisY - 4], [px(v), axisY + 4]], ink: 'grey', width: 1.5 }
        : { k: 'path', pts: [[axisX - 4, py(v)], [axisX + 4, py(v)]], ink: 'grey', width: 1.5 });
      marks.push(across
        ? { k: 'text', at: [px(v), axisY + 15], text: tidy(v), ink: 'grey', size: 12 }
        : { k: 'text', at: [axisX - 8, py(v)], text: tidy(v), ink: 'grey', size: 12, anchor: 'end' });
    }
  }
  marks.push({ k: 'path', pts: [[P / 2, axisY], [W - P / 2, axisY]], ink: 'grey', width: 1.8, arrow: true });
  marks.push({ k: 'path', pts: [[axisX, H - P / 2], [axisX, P / 2]], ink: 'grey', width: 1.8, arrow: true });
  curves.forEach((c, i) => {
    let run: Pt[] = [];
    const flush = () => {
      if (run.length > 1) marks.push({ k: 'path', pts: run, ink: CURVES[i] });
      run = [];
    };
    // Cut each curve exactly where it leaves the frame.
    const edge = ([ax, ay]: Pt, [bx, by]: Pt): Pt => {
      const y = (by > y1 || ay > y1) ? y1 : y0;
      return [px(ax + ((y - ay) / (by - ay)) * (bx - ax)), py(y)];
    };
    const inside = (y: number) => y >= y0 && y <= y1;
    let last: Pt | null = null;
    for (const [x, y] of c.points) {
      const p: Pt | null = y === null ? null : [x, y];
      if (p && inside(p[1])) {
        if (last && !inside(last[1])) run.push(edge(last, p));
        run.push([px(p[0]), py(p[1])]);
      } else {
        if (p && last && inside(last[1])) run.push(edge(last, p));
        flush();
      }
      last = p;
    }
    flush();
    marks.push({ k: 'text', at: [W - 6, 14 + i * 18], text: item.curves[i].replace(/^y\s*=\s*/, 'y = ').replace(/^(?!y =)/, 'y = ').replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/\*/g, '·'), ink: CURVES[i], anchor: 'end', size: 14 });
  });
  for (const p of item.points ?? []) {
    marks.push({ k: 'circle', at: [px(p.at[0]), py(p.at[1])], r: 4, ink: 'red', fill: true });
    marks.push({ k: 'text', at: [px(p.at[0]) + 9, py(p.at[1]) - 12], text: p.label ?? `(${tidy(p.at[0])}, ${tidy(p.at[1])})`, ink: 'red', anchor: 'start', size: 13 });
  }
  return { w: W, h: H, marks };
}

export function figure(shapes: Shape[]): { w: number; h: number; marks: Mark[] } {
  const S = 340, P = 30;
  const at = ([x, y]: Pt): Pt => [P + (x / 100) * (S - 2 * P), S - P - (y / 100) * (S - 2 * P)];
  const mid = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    return [(a[0] + b[0]) / 2 - (dy / len) * 16, (a[1] + b[1]) / 2 + (dx / len) * 16];
  };
  const marks = shapes.flatMap((s): Mark[] => {
    if (s.kind === 'polygon') {
      const pts = s.points.map(at);
      const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
      return [{ k: 'path', pts, closed: true, ink: 'blue' }, ...(s.labels ?? []).flatMap((text, i): Mark[] => {
        if (!text || !pts[i]) return [];
        const dx = pts[i][0] - cx, dy = pts[i][1] - cy, len = Math.hypot(dx, dy) || 1;
        return [{ k: 'text', at: [pts[i][0] + (dx / len) * 16, pts[i][1] + (dy / len) * 16], text, ink: 'blue', size: 17 }];
      })];
    }
    if (s.kind === 'circle') return [{ k: 'circle', at: at(s.at), r: (s.r / 100) * (S - 2 * P), ink: 'blue' }, ...(s.label ? [{ k: 'text', at: at(s.at), text: s.label, ink: 'blue' } as Mark] : [])];
    if (s.kind === 'label') return [{ k: 'text', at: at(s.at), text: s.text, ink: 'amber', size: 16 }];
    const a = at(s.from), b = at(s.to);
    return [{ k: 'path', pts: [a, b], arrow: s.kind === 'arrow', ink: 'amber' }, ...(s.label ? [{ k: 'text', at: mid(a, b), text: s.label, ink: 'amber', size: 16 } as Mark] : [])];
  });
  return { w: S, h: S, marks };
}

const isTutor = (editor: Editor, id: TLShapeId) => Boolean(editor.getShape(id)?.meta.ai);

/** Free space to the right of everything on the page, or below it on a narrow screen. */
function freeSpot(editor: Editor): { x: number; y: number } {
  const ids = [...editor.getCurrentPageShapeIds()];
  const boxes = ids.map((id) => editor.getShapePageBounds(id)).filter((b) => b !== undefined);
  const view = editor.getViewportPageBounds();
  if (!boxes.length) return { x: view.x + 0.35 * view.w, y: view.y + 90 / editor.getZoomLevel() };
  const all = Box.Common(boxes);
  const student = ids.filter((id) => !isTutor(editor, id)).map((id) => editor.getShapePageBounds(id)).filter((b) => b !== undefined);
  const top = student.length ? Box.Common(student) : all;
  if (editor.getViewportScreenBounds().w < 700) return { x: all.x, y: all.maxY + 60 };
  return { x: all.maxX + 90, y: Math.max(top.y, Math.min(view.y + 60, top.maxY)) };
}

export async function drawDemo(editor: Editor, id: string, items: DemoItem[], lines: Line[]): Promise<number> {
  // Work everything out before touching the board, so a failure leaves it unchanged.
  const ready = (await Promise.all(items.map(async (item) => {
    try {
      if (item.do === 'graph') return { item, drawing: await graph(item) };
      if (item.do === 'figure') return { item, drawing: figure(item.shapes) };
      return { item };
    } catch {
      return null;
    }
  }))).filter((r) => r !== null);

  const spot = freeSpot(editor);
  let y = spot.y;
  let count = 0;
  const made: TLShapeId[] = [];
  const step = (shapes: TLShapePartial[]) => {
    // One undo step per instruction, so they can be taken back one at a time.
    editor.markHistoryStoppingPoint('tutor');
    const withIds = shapes.map((s) => ({ ...s, id: createShapeId(), meta: { ai: id } }));
    editor.createShapes(withIds);
    made.push(...withIds.map((s) => s.id));
    count += 1;
  };
  const note = (text: string, x: number, at: number, size = 20): TLShapePartial =>
    ({ id: createShapeId(), type: 'text', x, y: at, props: { richText: toRichText(text), color: 'violet', font: 'sans', size: 's', scale: size / 18, w: 380, autoSize: text.length < 36 } });

  for (const r of ready) {
    if (r.drawing) {
      const { w, h, marks } = r.drawing;
      step([{ id: createShapeId(), type: 'drawing', x: spot.x, y, props: { w, h, vw: w, vh: h, marks } }]);
      y += h + 24;
    } else if (r.item.do === 'text') {
      step([note(r.item.text, spot.x, y)]);
      y += 30 * Math.ceil(r.item.text.length / 36) + 14;
    } else if (r.item.do === 'equation') {
      const size = measure(r.item.latex, 28);
      const above = r.item.note ? 26 * Math.ceil(r.item.note.length / 42) + 4 : 0;
      step([
        ...(r.item.note ? [note(r.item.note, spot.x, y, 16)] : []),
        { id: createShapeId(), type: 'equation', x: spot.x + 16, y: y + above, props: { latex: r.item.latex, ...size, size: 28, ink: 'blue' } },
      ]);
      y += above + size.h + 18;
    } else if (r.item.do === 'mark') {
      const box = lines[r.item.line - 1]?.box;
      if (!box) continue;
      const pad = 12;
      const shapes: TLShapePartial[] = [];
      if (r.item.how === 'circle') shapes.push({ id: createShapeId(), type: 'geo', x: box.x - pad, y: box.y - pad, props: { geo: 'ellipse', w: box.w + 2 * pad, h: box.h + 2 * pad, color: 'violet', fill: 'none', size: 's', dash: 'draw' } });
      if (r.item.how === 'highlight') shapes.push({ id: createShapeId(), type: 'highlight', x: box.x, y: box.y + box.h / 2, opacity: 0.6, props: { segments: [{ type: 'straight', points: [{ x: 0, y: 0, z: 0.5 }, { x: box.w, y: 0, z: 0.5 }] }], color: 'yellow', size: 'l', isComplete: true, scale: Math.max(1, box.h / 40) } });
      const right = box.x + box.w + pad;
      if (r.item.how === 'arrow') shapes.push({ id: createShapeId(), type: 'arrow', x: right + 60, y: box.y + box.h / 2, props: { start: { x: 0, y: 0 }, end: { x: -56, y: 0 }, color: 'violet', size: 's' } });
      if (r.item.note) shapes.push(note(r.item.note, right + (r.item.how === 'arrow' ? 66 : 10), box.y + box.h / 2 - 12, 16));
      step(shapes);
    }
  }
  const drawn = made.map((s) => editor.getShapePageBounds(s)).filter((b) => b !== undefined);
  if (drawn.length) {
    const target = Box.Common(drawn);
    if (!editor.getViewportPageBounds().contains(target)) {
      editor.zoomToBounds(Box.Common([target, editor.getViewportPageBounds()]), { animation: { duration: 300 }, targetZoom: 1, inset: 40 });
    }
  }
  return count;
}

export function removeDemo(editor: Editor, id?: string) {
  const ids = editor.store.allRecords().filter((r) => r.typeName === 'shape' && (id ? r.meta.ai === id : r.meta.ai)).map((r) => r.id as TLShapeId);
  editor.markHistoryStoppingPoint('remove tutor drawing');
  editor.deleteShapes(ids);
}
