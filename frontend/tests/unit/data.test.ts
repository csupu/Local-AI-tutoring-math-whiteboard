import { beforeEach, expect, test } from 'vitest';
import { duplicate, exportAll, exportSession, importFile, newSession, unusedSession } from '../../src/lib/data';
import { get, list, merge, put, remove, wipe } from '../../src/lib/store';
import type { Session } from '../../src/lib/types';

beforeEach(() => wipe());

test('importing a session that is already here adds a copy and changes nothing', async () => {
  const id = await newSession({ title: 'Homework' });
  await put('board', id, { store: {} });
  const file = await exportSession(id);
  await put('session', id, { ...(await get<Session>('session', id))!, title: 'Edited since' });
  await importFile(file);
  expect((await list<Session>('session')).map((s) => s.title).sort()).toEqual(['Edited since', 'Homework']);
});

test('a backup restores into an empty browser and never holds keys', async () => {
  localStorage.setItem('mathtutor.keys', JSON.stringify({ gemini: 'very-secret' }));
  await newSession({ title: 'One' });
  const file = await exportAll();
  expect(file).not.toContain('very-secret');
  await wipe();
  expect((await importFile(file)).sessions).toBe(1);
  expect((await list<Session>('session'))[0].title).toBe('One');
});

test('files that are not ours are refused', async () => {
  await expect(importFile('{"hello":1}')).rejects.toThrow();
  await expect(importFile('nonsense')).rejects.toThrow();
});

test('the newest edit wins when copies are merged', async () => {
  await put('session', 'a', { title: 'mine' });
  expect(await merge([{ kind: 'session', id: 'a', updated: 1, deleted: false, data: { title: 'old' } }])).toBe(0);
  expect(await merge([{ kind: 'session', id: 'a', updated: Date.now() + 9999, deleted: false, data: { title: 'new' } }])).toBe(1);
  expect(await get('session', 'a')).toEqual({ title: 'new' });
  await remove('session', 'a');
  expect(await get('session', 'a')).toBeNull();
});

test('a blank session is reused, a named or duplicated one is not', async () => {
  const id = await newSession();
  expect(await unusedSession()).toBe(id);
  await newSession({ title: 'Named' });
  await remove('session', id);
  expect(await unusedSession()).toBeUndefined();
  const copy = await duplicate((await list<Session>('session'))[0].id);
  expect((await get<Session>('session', copy))!.title).toBe('Named (copy)');
});
