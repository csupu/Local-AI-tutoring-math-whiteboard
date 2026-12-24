/** Keeps a second copy: in the local app's database, or in the student's account on a hosted site. */

import { useSyncExternalStore } from 'react';
import { api, edition } from './edition';
import { settings } from './settings';
import { getMeta, merge, onChange, setMeta, updatedSince, type Rec } from './store';

export type SyncState = { state: 'off' | 'idle' | 'busy' | 'failed'; at?: number; error?: string };
let state: SyncState = { state: 'off' };
const listeners = new Set<() => void>();
const set = (s: SyncState) => {
  state = s;
  listeners.forEach((f) => f());
};
export const syncState = () => state;
export const useSync = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), syncState);

let running: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = once().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

/** Records pushed in pieces small enough for the server's size limit. */
const PIECE = 6_000_000;

async function once(): Promise<void> {
  if (edition() === 'static' || (edition() === 'hosted' && !(settings().sync && (await getMeta('account'))))) return set({ state: 'off' });
  set({ ...state, state: 'busy' });
  try {
    const sent = (await getMeta<number>('sent')) ?? 0;
    const mine = (await updatedSince(sent)).sort((a, b) => a.updated - b.updated);
    let piece: Rec[] = [], size = 0;
    const push = async () => {
      if (!piece.length) return;
      await api('/api/records', { json: piece });
      await setMeta('sent', piece[piece.length - 1].updated);
      piece = [];
      size = 0;
    };
    for (const rec of mine) {
      const bytes = JSON.stringify(rec).length;
      if (piece.length && (size + bytes > PIECE || piece.length >= 200)) await push();
      piece.push(rec);
      size += bytes;
    }
    await push();
    for (let more = true; more;) {
      const since = (await getMeta<number>('cursor')) ?? 0;
      const page = await api<{ records: Rec[]; cursor: number; more: boolean }>(`/api/records?since=${since}`);
      await merge(page.records);
      await setMeta('cursor', page.cursor);
      more = page.more;
    }
    set({ state: 'idle', at: Date.now() });
  } catch (error) {
    set({ state: 'failed', at: state.at, error: (error as Error).message });
  }
}

export function startSync() {
  let timer = 0;
  onChange(() => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void syncNow(), 3000);
  });
  window.addEventListener('online', () => void syncNow());
  void syncNow();
}
