/** Splits a page into separate problems and checks each one with the mathematics engine. */

import { math, MathError } from '../lib/math';
import type { Line } from '../lib/types';
import { isProse, lookAlike, normal } from '../recognition/latex';

const ANSWER = /^[a-zA-Z](_?\w)?\s*=\s*[^a-zA-Z=]*$/;
const strip = (t: string) => t.replace(/\\[a-zA-Z]+/g, '');

/** Lines on one page in reading order. */
export const inOrder = (lines: Line[], page: string): Line[] =>
  lines.filter((l) => l.page === page).sort((a, b) => {
    const shared = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
    return shared > 0.5 * Math.min(a.box.h, b.box.h) ? a.box.x - b.box.x : a.box.y - b.box.y;
  });

/** A new problem starts after a wide gap, after a finished answer, or where the student says so. */
export function blocks(lines: Line[]): Line[][] {
  const out: Line[][] = [];
  const gaps = lines.slice(1).map((l, i) => l.box.y - (lines[i].box.y + lines[i].box.h)).filter((g) => g > 0).sort((a, b) => a - b);
  const usual = gaps[gaps.length >> 1] ?? 0;
  const heights = lines.map((l) => l.box.h).sort((a, b) => a - b);
  const tall = heights[heights.length >> 1] ?? 40;
  lines.forEach((line, i) => {
    const before = lines[i - 1];
    let fresh = !before;
    if (before) {
      const gap = line.box.y - (before.box.y + before.box.h);
      const finished = ANSWER.test(before.text.trim()) && /[a-zA-Z]/.test(strip(line.text)) && line.text.includes('=') && !/^[a-zA-Z]\s*=/.test(line.text.trim()) && out[out.length - 1].length > 1;
      fresh = line.start ?? ((gap > 2.5 * tall && gap > 2 * usual) || finished);
    }
    if (fresh) out.push([line]);
    else out[out.length - 1].push(line);
  });
  return out;
}

async function checkBlock(block: Line[]): Promise<Line[]> {
  const readable = block.filter((l) => l.state === 'ready' && l.text && !isProse(l.text));
  const verdicts = new Map<string, Partial<Line>>();
  if (readable.length) {
    try {
      const texts = readable.map((l) => l.text);
      const result = await math('check', { lines: texts });
      for (const step of result.steps) {
        const line = readable[step.index];
        verdicts.set(line.id, { status: step.status, note: step.note, mistake: step.mistake });
        if (step.status !== 'incorrect' || line.corrected || line.agreed) continue;
        // Before calling it wrong, see whether another reading of the ink would be right.
        const twin = lookAlike(line.text, texts.filter((_, i) => i !== step.index));
        for (const other of [...line.alternatives.map((a) => a.text), ...(twin ? [twin] : [])]) {
          const again = await math('check', { lines: texts.map((t, i) => (i === step.index ? other : t)) });
          if (again.steps[step.index].status === 'verified') {
            verdicts.set(line.id, { status: 'ambiguous', misread: other, note: `This may be a misreading rather than a mistake. Did you write $${other}$?` });
            break;
          }
        }
      }
    } catch (error) {
      const note = error instanceof MathError ? error.message : "This couldn't be checked.";
      readable.forEach((l) => verdicts.set(l.id, { status: 'unable', note }));
    }
  }
  return block.map((l) => ({ ...l, status: undefined, note: undefined, mistake: undefined, misread: undefined, ...(verdicts.get(l.id) ?? {}) }));
}

/** Verdicts are recomputed only for problems whose text changed. */
const cache = new Map<string, Promise<Line[]>>();
export async function checkPage(lines: Line[]): Promise<Line[]> {
  const checked = await Promise.all(blocks(lines).map((block) => {
    const key = JSON.stringify(block.map((l) => [l.id, l.state, normal(l.text), l.corrected, l.agreed, l.alternatives.map((a) => a.text)]));
    let found = cache.get(key);
    if (!found) {
      if (cache.size > 200) cache.clear();
      cache.set(key, (found = checkBlock(block)));
      void found.then((r) => r.some((l) => l.status === 'unable') && cache.delete(key));
    }
    return found.then((r) => r.map((v, i) => ({ ...block[i], status: v.status, note: v.note, mistake: v.mistake, misread: v.misread })));
  }));
  return checked.flat();
}
