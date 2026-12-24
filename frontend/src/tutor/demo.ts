/**
 * What a tutor may draw. Models send plain data; anything outside this list is dropped.
 * Nothing a model writes is ever run as code: graphs are computed by the mathematics engine.
 */

export type Pt = [number, number];
export type DemoItem =
  | { do: 'text'; text: string }
  | { do: 'equation'; latex: string; note?: string }
  | { do: 'mark'; line: number; how: 'circle' | 'highlight' | 'arrow'; note?: string }
  | { do: 'graph'; curves: string[]; x: Pt; y?: Pt; points?: { at: Pt; label?: string }[] }
  | { do: 'figure'; shapes: Shape[] };

/** Coordinates run from 0 to 100 with y going up, as on graph paper. */
export type Shape =
  | { kind: 'polygon'; points: Pt[]; labels?: string[] }
  | { kind: 'segment' | 'arrow'; from: Pt; to: Pt; label?: string }
  | { kind: 'circle'; at: Pt; r: number; label?: string }
  | { kind: 'label'; at: Pt; text: string };

export const DEMO_GUIDE = `If a drawing would help, end your reply with one block like this. It is optional.
\`\`\`board
[{"do":"text","text":"Balance both sides"},
 {"do":"equation","latex":"3x = 15","note":"Subtract 5"},
 {"do":"mark","line":2,"how":"circle","note":"Look here"},
 {"do":"graph","curves":["x^2","(x-2)^2+1"],"x":[-4,6],"points":[{"at":[2,1],"label":"vertex"}]},
 {"do":"figure","shapes":[{"kind":"polygon","points":[[10,10],[80,10],[10,60]],"labels":["A","B","C"]},{"kind":"segment","from":[10,10],"to":[80,10],"label":"4"}]}]
\`\`\`
Figure coordinates run from 0 to 100. "line" is a line number of the student's work. Follow the same rules about answers in the drawing.`;

const text = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pair = (v: unknown, lo = -1e6, hi = 1e6): Pt | null => {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [a, b] = v.map(num);
  return a === null || b === null || a < lo || a > hi || b < lo || b > hi ? null : [a, b];
};
const range = (v: unknown): Pt | null => {
  const p = pair(v, -1000, 1000);
  return p && p[1] - p[0] >= 0.1 ? p : null;
};

function shape(v: Record<string, unknown>): Shape | null {
  const label = text(v.label, 40) ?? undefined;
  if (v.kind === 'polygon' && Array.isArray(v.points)) {
    const points = v.points.slice(0, 12).map((p) => pair(p, -20, 120));
    if (points.length < 3 || points.some((p) => !p)) return null;
    return { kind: 'polygon', points: points as Pt[], labels: Array.isArray(v.labels) ? v.labels.slice(0, 12).map((l) => text(l, 20) ?? '') : undefined };
  }
  if (v.kind === 'segment' || v.kind === 'arrow') {
    const from = pair(v.from, -20, 120), to = pair(v.to, -20, 120);
    return from && to ? { kind: v.kind, from, to, label } : null;
  }
  if (v.kind === 'circle') {
    const at = pair(v.at, -20, 120), r = num(v.r);
    return at && r !== null && r > 0 && r <= 80 ? { kind: 'circle', at, r, label } : null;
  }
  if (v.kind === 'label') {
    const at = pair(v.at, -20, 120), t = text(v.text, 40);
    return at && t ? { kind: 'label', at, text: t } : null;
  }
  return null;
}

function item(v: Record<string, unknown>): DemoItem | null {
  if (v.do === 'text') {
    const t = text(v.text);
    return t ? { do: 'text', text: t } : null;
  }
  if (v.do === 'equation') {
    const latex = text(v.latex, 300)?.replace(/^\$+|\$+$/g, '');
    return latex ? { do: 'equation', latex, note: text(v.note, 120) ?? undefined } : null;
  }
  if (v.do === 'mark') {
    const line = num(v.line);
    const how = v.how === 'highlight' || v.how === 'arrow' ? v.how : 'circle';
    return line !== null && Number.isInteger(line) && line >= 1 && line <= 60 ? { do: 'mark', line, how, note: text(v.note, 80) ?? undefined } : null;
  }
  if (v.do === 'graph' && Array.isArray(v.curves)) {
    const curves = v.curves.slice(0, 4).map((c) => text(c, 120)).filter((c) => c !== null);
    const points = Array.isArray(v.points)
      ? v.points.slice(0, 10).flatMap((p: Record<string, unknown> | null) => {
        const at = pair(p?.at);
        return at ? [{ at, label: text(p?.label, 30) ?? undefined }] : [];
      }) : undefined;
    return curves.length ? { do: 'graph', curves, x: range(v.x) ?? [-10, 10], y: range(v.y) ?? undefined, points } : null;
  }
  if (v.do === 'figure' && Array.isArray(v.shapes)) {
    const shapes = v.shapes.slice(0, 40).map((s: unknown) => (s && typeof s === 'object' ? shape(s as Record<string, unknown>) : null)).filter((s) => s !== null);
    return shapes.length ? { do: 'figure', shapes } : null;
  }
  return null;
}

/** Drawing instructions found in a reply, and how many had to be dropped. */
export function readDemo(reply: string): { items: DemoItem[]; dropped: number } {
  const body = /```(?:board|json)\s*([\s\S]*?)(?:```|$)/.exec(reply)?.[1];
  if (!body) return { items: [], dropped: 0 };
  let parsed: unknown;
  try {
    // Models often forget to double the backslashes of LaTeX inside JSON.
    parsed = JSON.parse(body.replace(/\\\\|\\(["/])|\\/g, (m, q: string | undefined) => (m === '\\\\' ? m : q ? m : '\\\\')));
  } catch {
    return { items: [], dropped: 1 };
  }
  const all = (Array.isArray(parsed) ? parsed : [parsed]).slice(0, 30);
  const items = all.map((v: unknown) => (v && typeof v === 'object' ? item(v as Record<string, unknown>) : null)).filter((i) => i !== null);
  return { items, dropped: all.length - items.length };
}
