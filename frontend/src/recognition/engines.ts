/** Every way MathTutor can turn ink into text, behind one function. */

import { settings, type EngineRef } from '../lib/settings';
import type { Point } from '../lib/types';
import { chat, isLocal, nameOf, ProviderError, split } from '../providers';
import { readWithComer } from './comer';
import { parseReply } from './latex';
import { hasInk, picture, type Look } from './render';

export const BUILT_IN = 'comer';

const PROMPT =
  'Transcribe the handwriting in this image into LaTeX. Write one output line for each handwritten line, top to bottom. ' +
  'Copy every symbol exactly as written, including mistakes and unfinished work. Do not solve, simplify, correct or explain. ' +
  'Write ordinary words inside \\text{...}. Output only the LaTeX, without $ signs or code fences.';

export interface Read {
  /** One entry per line asked for. */
  texts: string[];
  raw: string;
  image: string;
  ms: number;
  confidence?: number;
}

export function engineName(ref: EngineRef): string {
  if (ref === BUILT_IN) return 'Built-in reader';
  const { conn, model } = split(ref);
  return conn ? `${model.split('/').pop()} (${nameOf(conn)})` : 'A removed model';
}

export const isLocalEngine = (ref: EngineRef): boolean => {
  if (ref === BUILT_IN) return true;
  const { conn, model } = split(ref);
  return Boolean(conn && isLocal(conn, model));
};

export async function readImage(ref: EngineRef, image: string, signal?: AbortSignal): Promise<Omit<Read, 'image'>> {
  if (!(await hasInk(image))) throw new ProviderError('empty', 'The picture of your writing came out blank, so it was not sent.');
  const { text, ms } = await chat(ref, {
    messages: [{ role: 'user', text: PROMPT, images: [image] }], signal, maxTokens: 1000,
    // The first request may also have to load the model into memory.
    timeoutMs: isLocalEngine(ref) ? 120_000 : 45_000,
  });
  return { texts: parseReply(text), raw: text, ms };
}

export async function readInk(ref: EngineRef, rows: Point[][][], signal?: AbortSignal, enhanced = false): Promise<Read> {
  const { ink } = settings();
  const look: Look = { width: ink.imageWidth + (enhanced ? 3 : 0), smoothing: enhanced ? !ink.smoothing : ink.smoothing };
  const image = picture(rows, look);
  if (ref === BUILT_IN) {
    const started = performance.now();
    const reads = [];
    for (const row of rows) {
      signal?.throwIfAborted();
      reads.push(await readWithComer(row, enhanced ? 4 : 3));
    }
    return {
      texts: reads.map((r) => r.text), raw: reads.map((r) => r.raw).join('\n'), image, ms: performance.now() - started,
      confidence: Math.min(...reads.map((r) => r.confidence)),
    };
  }
  const read = await readImage(ref, image, signal);
  // One written line that came back as several rows is still one line.
  const texts = rows.length === 1 && read.texts.length > 1 ? [read.texts.join(' ')] : read.texts;
  return { ...read, texts, image };
}
