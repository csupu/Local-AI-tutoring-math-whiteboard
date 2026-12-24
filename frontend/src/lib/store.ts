/** Everything a student saves lives in this browser's IndexedDB; sync.ts copies it elsewhere when asked. */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { useEffect, useState } from 'react';

export type Kind = 'session' | 'board' | 'activity' | 'sample' | 'settings';

export interface Rec<T = unknown> {
  kind: Kind;
  id: string;
  updated: number;
  deleted: boolean;
  data: T | null;
}

interface Schema extends DBSchema {
  records: { key: [Kind, string]; value: Rec; indexes: { kind: Kind; updated: number } };
  meta: { key: string; value: unknown };
}

let opening: Promise<IDBPDatabase<Schema>> | null = null;

export function db(): Promise<IDBPDatabase<Schema>> {
  opening ??= openDB<Schema>('mathtutor', 1, {
    upgrade(d) {
      const records = d.createObjectStore('records', { keyPath: ['kind', 'id'] });
      records.createIndex('kind', 'kind');
      records.createIndex('updated', 'updated');
      d.createObjectStore('meta');
    },
    terminated() {
      opening = null;
    },
  });
  return opening;
}

export const uid = (): string => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

const listeners = new Set<(kind: Kind) => void>();
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('mathtutor-records');
if (channel) channel.onmessage = (e: MessageEvent<Kind>) => listeners.forEach((f) => f(e.data));

export function onChange(f: (kind: Kind) => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

function changed(kind: Kind) {
  listeners.forEach((f) => f(kind));
  channel?.postMessage(kind);
}

export async function get<T>(kind: Kind, id: string): Promise<T | null> {
  const rec = await (await db()).get('records', [kind, id]);
  return rec && !rec.deleted ? (rec.data as T) : null;
}

export async function list<T>(kind: Kind): Promise<T[]> {
  const all = await (await db()).getAllFromIndex('records', 'kind', kind);
  return all.filter((r) => !r.deleted).map((r) => r.data as T);
}

export async function put(kind: Kind, id: string, data: unknown): Promise<void> {
  const d = await db();
  const previous = await d.get('records', [kind, id]);
  // Always newer than the copy it replaces, even if this computer's clock moved back.
  const updated = Math.max(Date.now(), (previous?.updated ?? 0) + 1);
  await d.put('records', { kind, id, updated, deleted: false, data });
  changed(kind);
}

/** Deleting leaves an empty marker so other synced devices remove their copy too. */
export async function remove(kind: Kind, id: string): Promise<void> {
  const d = await db();
  const previous = await d.get('records', [kind, id]);
  await d.put('records', { kind, id, updated: Math.max(Date.now(), (previous?.updated ?? 0) + 1), deleted: true, data: null });
  changed(kind);
}

/** Store records that came from elsewhere. The newest edit wins. */
export async function merge(incoming: Rec[]): Promise<number> {
  const tx = (await db()).transaction('records', 'readwrite');
  const kinds = new Set<Kind>();
  let count = 0;
  for (const rec of incoming) {
    const mine = await tx.store.get([rec.kind, rec.id]);
    if (mine && mine.updated >= rec.updated) continue;
    await tx.store.put(rec);
    kinds.add(rec.kind);
    count += 1;
  }
  await tx.done;
  kinds.forEach(changed);
  return count;
}

export async function updatedSince(since: number): Promise<Rec[]> {
  return (await db()).getAllFromIndex('records', 'updated', IDBKeyRange.lowerBound(since, true));
}

export const getMeta = async <T>(key: string): Promise<T | undefined> => (await (await db()).get('meta', key)) as T | undefined;
export const setMeta = async (key: string, value: unknown): Promise<void> => void (await (await db()).put('meta', value, key));

export async function wipe(): Promise<void> {
  const d = await db();
  await Promise.all([d.clear('records'), d.clear('meta')]);
  (['session', 'activity', 'sample'] as Kind[]).forEach(changed);
}

/** Live list of one kind of record. `null` until the first read finishes. */
export function useList<T>(kind: Kind): T[] | null {
  const [rows, setRows] = useState<T[] | null>(null);
  useEffect(() => {
    let live = true;
    const read = () => void list<T>(kind).then((r) => live && setRows(r));
    read();
    const stop = onChange((k) => k === kind && read());
    return () => {
      live = false;
      stop();
    };
  }, [kind]);
  return rows;
}
