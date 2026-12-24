/** Export, import, copy and recovery of saved work. Importing never replaces anything already here. */

import { openDB } from 'idb';
import { complete, settings, update, type Settings } from './settings';
import { db, get, getMeta, list, merge, put, remove, setMeta, uid, type Rec } from './store';
import type { Activity, Session } from './types';

export const DEMO = 'Demo';
export const UNTITLED = 'Untitled session';

export const blankSession = (over: Partial<Session> = {}): Session => ({
  id: uid(), title: UNTITLED, topic: '', created: Date.now(), updated: Date.now(), archived: false, notes: '', pages: 1,
  lines: [], chat: [], problems: [], seconds: 0, ...over,
});

const VERSION = 1;
interface Bundle {
  app: 'mathtutor';
  version: number;
  saved: string;
  records: Rec[];
  settings?: Settings;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export async function exportAll(): Promise<string> {
  const records = (await (await db()).getAll('records')).filter((r) => !r.deleted);
  // Keys are never part of an export.
  const bundle: Bundle = { app: 'mathtutor', version: VERSION, saved: new Date().toISOString(), records, settings: settings() };
  return JSON.stringify(bundle);
}

export async function exportSession(id: string): Promise<string> {
  const d = await db();
  const records = (await Promise.all([d.get('records', ['session', id]), d.get('records', ['board', id])])).filter((r) => r !== undefined);
  return JSON.stringify({ app: 'mathtutor', version: VERSION, saved: new Date().toISOString(), records } satisfies Bundle);
}

function parse(text: string): Bundle {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  if (!isObject(raw) || raw.app !== 'mathtutor' || !Array.isArray(raw.records)) throw new Error("This isn't a MathTutor file.");
  if (Number(raw.version) > VERSION) throw new Error('This file comes from a newer MathTutor. Update this one first.');
  return raw as unknown as Bundle;
}

const KINDS = ['session', 'board', 'activity', 'sample'];
const valid = (r: Rec): boolean => isObject(r) && KINDS.includes(r.kind) && typeof r.id === 'string' && /^[\w-]{1,80}$/.test(r.id) && isObject(r.data);

/** Fill anything an older or hand-edited file leaves out. */
const session = (data: unknown): Session => {
  const s = { ...blankSession(), ...(data as Partial<Session>) };
  return { ...s, title: String(s.title), lines: Array.isArray(s.lines) ? s.lines : [], chat: Array.isArray(s.chat) ? s.chat : [], problems: Array.isArray(s.problems) ? s.problems : [] };
};

export async function importFile(text: string, options: { withSettings?: boolean } = {}): Promise<{ sessions: number; opened?: string }> {
  const bundle = parse(text);
  const records = bundle.records.filter(valid);
  const d = await db();
  const ids = new Map<string, string>();
  for (const r of records) {
    if (r.kind !== 'session') continue;
    // A session that is already here is added as a copy, so nothing is overwritten.
    ids.set(r.id, (await d.get('records', ['session', r.id])) ? uid() : r.id);
  }
  const rest: Rec[] = [];
  for (const r of records) {
    if (r.kind === 'session') {
      const id = ids.get(r.id)!;
      await put('session', id, { ...session(r.data), id });
    } else if (r.kind === 'board') {
      if (ids.has(r.id)) await put('board', ids.get(r.id)!, r.data);
    } else rest.push({ ...r, deleted: false, updated: Number(r.updated) || Date.now() });
  }
  await merge(rest);
  if (options.withSettings && isObject(bundle.settings)) update(complete(bundle.settings));
  return { sessions: ids.size, opened: [...ids.values()][0] };
}

export async function duplicate(id: string): Promise<string> {
  const [s, board] = await Promise.all([get<Session>('session', id), get('board', id)]);
  if (!s) throw new Error('That session no longer exists.');
  const copy = uid();
  if (board) await put('board', copy, board);
  await put('session', copy, { ...s, id: copy, title: `${s.title} (copy)`, created: Date.now(), updated: Date.now(), archived: false });
  return copy;
}

export async function deleteSession(id: string): Promise<void> {
  await Promise.all([remove('session', id), remove('board', id)]);
}

export async function newSession(over: Partial<Session> = {}): Promise<string> {
  const s = blankSession(over);
  await put('session', s.id, s);
  return s.id;
}

/** A session that was opened and never written in, so "New whiteboard" doesn't leave a trail of empty ones. */
export async function unusedSession(): Promise<string | undefined> {
  const open = new Set((await navigator.locks?.query())?.held?.map((l) => l.name));
  for (const s of await list<Session>('session')) {
    if (s.title !== UNTITLED || s.archived || s.topic || s.notes || s.lines.length || s.chat.length || s.problems.length || s.pages > 1 || open.has(`mathtutor-${s.id}`)) continue;
    const board = await get<{ store?: Record<string, { typeName?: string }> }>('board', s.id);
    if (!Object.values(board?.store ?? {}).some((r) => r.typeName === 'shape')) return s.id;
  }
}

// ---------- the whiteboard from earlier versions ----------

const OLD = 'TLDRAW_DOCUMENT_v2mathtools-board';

/** Copy the board saved by the first MathTutor into a session. The original is left where it is. */
export async function adoptOldBoard(): Promise<string | null> {
  if (await getMeta('old-board')) return null;
  const present = await indexedDB.databases?.().then((all) => all.some((d) => d.name === OLD)).catch(() => false);
  if (!present) return null;
  const old = await openDB(OLD);
  try {
    if (!old.objectStoreNames.contains('records') || !old.objectStoreNames.contains('schema')) return null;
    const [records, schema] = await Promise.all([old.getAll('records') as Promise<{ id: string; typeName: string }[]>, old.get('schema', 'schema') as Promise<unknown>]);
    if (!records.some((r) => r.typeName === 'shape') || !schema) return null;
    const id = uid();
    await put('board', id, { store: Object.fromEntries(records.map((r) => [r.id, r])), schema });
    await newSession({ id, title: 'Whiteboard from the earlier version' });
    await setMeta('old-board', id);
    return id;
  } finally {
    old.close();
  }
}

export const attempts = async (): Promise<Activity[]> => (await list<Activity>('activity')).filter((a) => a.type === 'attempt');
