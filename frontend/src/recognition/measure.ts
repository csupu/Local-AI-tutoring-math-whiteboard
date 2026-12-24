/** Scores a reader on writing whose correct text is known. Used by calibration and by the benchmark. */

import { settings, type EngineRef } from '../lib/settings';
import type { Point } from '../lib/types';
import { BUILT_IN, readInk } from './engines';
import { cleanLine, problem, same, symbolErrorRate } from './latex';
import { readRows } from './manager';

/** Reads the way the whiteboard does: main reader, second try, then backups. */
export const AS_SET_UP = 'as-set-up';

export interface Known {
  label: string;
  strokes: Point[][];
  /** What kind of mathematics it is, for a breakdown. */
  kind?: string;
}

export interface ReadBack {
  text: string;
  ms: number;
  error?: string;
  engine?: string;
}

export interface Score {
  engine: EngineRef;
  samples: number;
  /** Same characters, ignoring only spaces. */
  exact: number;
  /** Same mathematics, ignoring spelling such as \dfrac or x^{2}. */
  normalized: number;
  /** Average share of symbols that had to be changed, from 0 to 1. */
  symbols: number;
  failed: number;
  /** Middle reading time of the readings that worked. */
  ms: number;
  /** Lines the main reader could not read and a backup did. Only for AS_SET_UP. */
  fallbacks: number;
  reads: ReadBack[];
}

const bare = (t: string) => t.replace(/\s+/g, '');

export function summarize(engine: EngineRef, samples: Known[], reads: ReadBack[], main?: EngineRef): Score {
  const times = reads.filter((r) => !r.error).map((r) => r.ms).sort((a, b) => a - b);
  return {
    engine, reads, samples: samples.length,
    exact: samples.filter((s, i) => reads[i] && !reads[i].error && bare(reads[i].text) === bare(cleanLine(s.label))).length,
    normalized: samples.filter((s, i) => reads[i] && !reads[i].error && same(reads[i].text, s.label)).length,
    // A line that was not read counts as completely wrong.
    symbols: samples.reduce((t, s, i) => t + (reads[i] && !reads[i].error ? Math.min(1, symbolErrorRate(reads[i].text, s.label)) : 1), 0) / Math.max(1, samples.length),
    failed: samples.filter((_, i) => !reads[i] || reads[i].error).length,
    ms: times[times.length >> 1] ?? 0,
    fallbacks: engine === AS_SET_UP ? reads.filter((r) => r.engine && r.engine !== main).length : 0,
  };
}

export async function score(engine: EngineRef, samples: Known[], signal: AbortSignal, onRead?: (done: number) => void): Promise<Score> {
  const reads: ReadBack[] = [];
  const warm = engine === AS_SET_UP ? null : engine;
  // Load the model first, so loading isn't counted as reading time.
  if (warm && samples.length) await readInk(warm, [samples[0].strokes], signal).catch(() => undefined);
  for (const s of samples) {
    signal.throwIfAborted();
    onRead?.(reads.length + 1);
    const started = performance.now();
    try {
      if (engine === AS_SET_UP) {
        const [o] = await readRows([s.strokes], signal);
        reads.push({ text: o.text, ms: performance.now() - started, error: o.error, engine: o.engine || undefined });
      } else {
        const r = await readInk(engine, [s.strokes], signal);
        reads.push({ text: r.texts[0] ?? '', ms: r.ms, error: problem(r.texts[0] ?? '') ?? undefined });
      }
    } catch (e) {
      if (signal.aborted) throw e;
      reads.push({ text: '', ms: 0, error: (e as Error).message });
    }
    // Three failures from the start mean the reader is not working, not that the writing is hard.
    if (engine !== BUILT_IN && reads.length === 3 && reads.every((r) => r.error)) break;
  }
  return summarize(engine, samples, reads, settings().recognition.primary);
}

/** Samples from "Export samples" or from scripts/benchmark. */
export function parseSamples(text: string): Known[] {
  const file = JSON.parse(text) as { app?: string; samples?: unknown };
  if (file.app !== 'mathtutor-samples' || !Array.isArray(file.samples)) throw new Error('This is not a MathTutor samples file.');
  return file.samples.filter((s: Partial<Known> | null): s is Known =>
    typeof s?.label === 'string' && Array.isArray(s.strokes) && s.strokes.length > 0
    && s.strokes.every((k) => Array.isArray(k) && k.length > 0 && k.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))));
}
