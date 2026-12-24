/**
 * Decides what to read, with which engine, and what to do when a reading fails.
 *
 * check the picture → read → read again with heavier strokes → next engine → ask the student.
 * Unchanged lines are never read twice, and a corrected line is never overwritten.
 */

import { settings, type EngineRef } from '../lib/settings';
import { getMeta, setMeta, uid } from '../lib/store';
import type { Line, Point, Reading, Stroke } from '../lib/types';
import { costsMoney, ProviderError, split } from '../providers';
import { readerState } from './comer';
import { BUILT_IN, engineName, isLocalEngine, readInk, type Read } from './engines';
import { boxOf, fingerprint, groupLines, isScrap, symbolHeight } from './ink';
import { problem, same } from './latex';

export interface Attempt {
  id: string;
  request: string;
  at: number;
  engine: string;
  enhanced: boolean;
  lines: number;
  image?: string;
  ink: Point[][][];
  raw?: string;
  parsed?: string[];
  ms?: number;
  error?: string;
  kind?: string;
}

const LOG_SIZE = 40;
let log: Attempt[] = [];
const watchers = new Set<() => void>();
const HISTORY = 'readings';
let recalled = false;
/** Readings kept from earlier visits, when the student turned that on. They never leave this browser. */
export async function recall(): Promise<void> {
  if (recalled || !settings().recognition.history) return;
  recalled = true;
  const old = (await getMeta<Attempt[]>(HISTORY)) ?? [];
  log = [...log, ...old.filter((o) => !log.some((a) => a.id === o.id))].slice(0, LOG_SIZE);
  watchers.forEach((f) => f());
}
export const forget = (): Promise<void> => setMeta(HISTORY, []);
export const attempts = () => log;
export const watchAttempts = (f: () => void) => (watchers.add(f), () => void watchers.delete(f));
function record(a: Attempt) {
  log = [a, ...log].slice(0, LOG_SIZE);
  watchers.forEach((f) => f());
  if (settings().recognition.history) void recall().then(() => setMeta(HISTORY, log)).catch(() => undefined);
}

export interface Outcome {
  text: string;
  engine: string;
  agreed: boolean;
  alternatives: Reading[];
  error?: string;
}

/** Engines to try, in order, after removing ones the student's rules don't allow. */
export function plan(only?: EngineRef): EngineRef[] {
  const { recognition: r, localOnly, paidFallback } = settings();
  if (only) return [only];
  const chain = [r.primary, ...r.backups].filter((e, i, all) => e && all.indexOf(e) === i);
  return chain.filter((e, i) => {
    if (e === BUILT_IN) return true;
    const { conn, model } = split(e);
    if (!conn || (localOnly && !isLocalEngine(e))) return false;
    return i === 0 || paidFallback || !costsMoney(conn, model);
  });
}

const TRANSIENT = new Set(['network', 'timeout', 'server', 'empty']);
/** Engines that just failed for a reason that won't fix itself quickly. */
const resting = new Map<string, number>();
export const wake = () => resting.clear();

async function attempt(engine: EngineRef, rows: Point[][][], request: string, signal: AbortSignal, enhanced: boolean): Promise<Read | ProviderError> {
  const base: Attempt = { id: uid(), request, at: Date.now(), engine: engineName(engine), enhanced, lines: rows.length, ink: rows };
  const started = performance.now();
  try {
    const read = await readInk(engine, rows, signal, enhanced);
    const count = read.texts.length === rows.length;
    const bad = count ? read.texts.map(problem).find(Boolean) : `Expected ${rows.length} lines but the model returned ${read.texts.length}.`;
    record({ ...base, image: read.image, raw: read.raw, parsed: read.texts, ms: read.ms, error: bad ?? undefined });
    return bad ? new ProviderError('empty', bad) : read;
  } catch (error) {
    if (signal.aborted) throw error;
    const e = error instanceof ProviderError ? error : new ProviderError('server', String(error));
    if (['auth', 'quota', 'rate_limit', 'model', 'no_vision', 'blocked'].includes(e.kind)) resting.set(engine, Date.now() + (e.kind === 'rate_limit' ? 60_000 : 300_000));
    record({ ...base, ms: performance.now() - started, error: e.message, kind: e.kind, raw: e.detail });
    return e;
  }
}

/** Read lines of ink. Services far away get all lines in one picture to save requests. */
export async function readRows(rows: Point[][][], signal: AbortSignal, only?: EngineRef): Promise<Outcome[]> {
  const request = uid().slice(0, 8);
  const engines = plan(only).filter((e) => only || (resting.get(e) ?? 0) < Date.now());
  const results: (Outcome | null)[] = rows.map(() => null);
  let last: ProviderError | null = null;

  for (const engine of engines) {
    let left = results.flatMap((r, i) => (r ? [] : [i]));
    if (!left.length) break;
    if (left.length > 1 && !isLocalEngine(engine)) {
      const read = await attempt(engine, left.map((i) => rows[i]), request, signal, false);
      if (read instanceof ProviderError) last = read;
      else left.forEach((i, k) => (results[i] = { text: read.texts[k], engine, agreed: false, alternatives: [] }));
      left = results.flatMap((r, i) => (r ? [] : [i]));
      if (last && !TRANSIENT.has(last.kind)) continue;
    }
    for (const i of left) {
      signal.throwIfAborted();
      let read = await attempt(engine, [rows[i]], request, signal, false);
      if (read instanceof ProviderError && TRANSIENT.has(read.kind) && settings().recognition.enhance) {
        read = await attempt(engine, [rows[i]], request, signal, true);
      }
      if (read instanceof ProviderError) {
        last = read;
        if (!TRANSIENT.has(read.kind)) break;
      } else results[i] = { text: read.texts[0], engine, agreed: false, alternatives: [] };
    }
  }

  // A second opinion from the built-in reader costs nothing and catches misreadings.
  const second = !only && settings().recognition.crossCheck && readerState().state === 'ready';
  if (second) {
    for (const [i, r] of results.entries()) {
      if (!r || r.engine === BUILT_IN) continue;
      const other = await attempt(BUILT_IN, [rows[i]], request, signal, false);
      if (other instanceof ProviderError) continue;
      if (same(other.texts[0], r.text)) r.agreed = true;
      else r.alternatives.push({ engine: BUILT_IN, text: other.texts[0] });
    }
  }
  return results.map((r) => r ?? {
    text: '', engine: '', agreed: false, alternatives: [],
    error: last?.message ?? 'Type what you wrote, or choose a handwriting reader in Settings.',
  });
}

const TYPED = 't:';
export const isTyped = (l: Line): boolean => l.hash.startsWith(TYPED);

/**
 * Match today's strokes with the lines already known. Lines whose ink is unchanged keep everything;
 * the rest come back in `changed` to be read. Typed text needs no reading.
 */
export function reconcile(page: string, strokes: Stroke[], typed: { shape: string; text: string; box: Line['box'] }[], known: Line[]): { lines: Line[]; changed: { line: Line; ink: Point[][] }[] } {
  const h = symbolHeight(strokes);
  const here = known.filter((l) => l.page === page);
  const old = here.filter((l) => !isTyped(l));
  const used = new Set<string>();
  const changed: { line: Line; ink: Point[][] }[] = [];
  const blank = { page, corrected: false, agreed: false, alternatives: [], engine: '', text: '', state: 'reading' as const };
  const lines = groupLines(strokes).flatMap((g): Line[] => {
    const box = boxOf(g.flatMap((s) => s.points));
    // Specks and large sketches are not lines of writing.
    if (isScrap(g, h) || (strokes.length > 3 && box.h > 7 * h)) return [];
    const hash = fingerprint(g);
    const shapes = g.map((s) => s.id);
    const shared = (l: Line) => l.shapes.filter((id) => shapes.includes(id)).length;
    const free = old.filter((l) => !used.has(l.id) && shared(l) > 0);
    const unchanged = free.find((l) => l.hash === hash);
    const match = unchanged ?? free.sort((a, b) => shared(b) - shared(a))[0];
    if (match) used.add(match.id);
    if (unchanged && unchanged.state === 'ready') return [{ ...unchanged, box, shapes }];
    const line: Line = match
      ? { ...match, box, shapes, hash, state: 'reading', error: undefined, suggestion: undefined }
      : { ...blank, id: uid(), shapes, hash, box };
    changed.push({ line, ink: g.map((s) => s.points) });
    return [line];
  });
  const written = typed.map((t): Line => {
    const match = here.find((l) => l.shapes[0] === t.shape);
    return { ...blank, ...match, id: match?.id ?? uid(), shapes: [t.shape], hash: TYPED + t.text, box: t.box, text: t.text, engine: 'Typed', corrected: true, state: 'ready' };
  });
  return { lines: [...lines, ...written], changed };
}

/** Put a reading into a line without ever replacing the student's own correction. */
export function apply(line: Line, o: Outcome): Line {
  if (line.corrected) {
    const differs = !o.error && !same(o.text, line.text);
    return { ...line, state: 'ready', suggestion: differs ? o.text : undefined };
  }
  if (o.error) return { ...line, state: 'failed', error: o.error, text: '', alternatives: [] };
  return { ...line, state: 'ready', text: o.text, engine: engineName(o.engine), agreed: o.agreed, alternatives: o.alternatives, error: undefined };
}
