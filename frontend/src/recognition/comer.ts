/** Page side of the built-in reader. */

import { useSyncExternalStore } from 'react';
import type { Point } from '../lib/types';
import { ProviderError } from '../providers/types';
import type { FromReader, ToReader } from './comer.worker';
import { joinTokens, loneBar } from './latex';
import { tensor } from './render';

export type ReaderState = { state: 'off' | 'loading' | 'ready' | 'failed'; done: number; total: number; error?: string };

let status: ReaderState = { state: 'off', done: 0, total: 0 };
const listeners = new Set<() => void>();
const set = (next: Partial<ReaderState>) => {
  status = { ...status, ...next };
  listeners.forEach((f) => f());
};

export const readerState = () => status;
export const useReader = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), readerState);

let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, (m: Extract<FromReader, { type: 'done' }>) => void>();

function send(m: { type: 'load' } | Omit<Extract<ToReader, { type: 'read' }>, 'id'>): Promise<Extract<FromReader, { type: 'done' }>> {
  if (!worker) {
    worker = new Worker(new URL('./comer.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<FromReader>) => {
      const reply = e.data;
      if (reply.type === 'progress') return set({ done: reply.done, total: reply.total });
      waiting.get(reply.id)?.(reply);
      waiting.delete(reply.id);
    };
    worker.onerror = () => {
      worker = null;
      waiting.forEach((done, id) => done({ id, type: 'done', error: "This browser couldn't start the built-in reader." }));
      waiting.clear();
    };
  }
  const id = next++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker!.postMessage({ ...m, id });
  });
}

let loading: Promise<void> | null = null;

export function loadReader(): Promise<void> {
  loading ??= (async () => {
    set({ state: 'loading', error: undefined });
    const { error } = await send({ type: 'load' });
    if (error) {
      loading = null;
      set({ state: 'failed', error });
      throw new ProviderError('network', "The built-in reader couldn't be downloaded. It needs the internet once, then works offline.", error);
    }
    set({ state: 'ready' });
  })();
  return loading;
}

export async function readWithComer(strokes: Point[][], width = 3): Promise<{ raw: string; text: string; confidence: number }> {
  await loadReader();
  const { text = '', confidence = 0, error } = await send({ type: 'read', ...tensor(strokes, width) });
  if (error) throw new ProviderError('server', "The built-in reader couldn't read this line.", error);
  return { raw: text, text: loneBar(joinTokens(text)), confidence };
}
