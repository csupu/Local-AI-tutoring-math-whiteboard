import { beforeEach, expect, test, vi } from 'vitest';
import { DEFAULTS, update } from '../../src/lib/settings';
import type { Line, Point, Stroke } from '../../src/lib/types';
import { ProviderError } from '../../src/providers';

const readInk = vi.hoisted(() => vi.fn());
vi.mock('../../src/recognition/engines', async (real) => ({ ...(await real<object>()), readInk }));
vi.mock('../../src/recognition/comer', () => ({ readerState: () => ({ state: 'off' }), readWithComer: vi.fn() }));
const { apply, plan, readRows, reconcile, wake } = await import('../../src/recognition/manager');

const ink: Point[][] = [[[0, 0], [10, 10]]];
const ok = (text: string) => ({ texts: [text], raw: text, image: '', ms: 1 });
const live = () => new AbortController().signal;

beforeEach(() => {
  wake();
  readInk.mockReset();
  update({ ...structuredClone(DEFAULTS), connections: [{ id: 'ollama', kind: 'ollama' }, { id: 'openai', kind: 'openai' }], recognition: { ...DEFAULTS.recognition, primary: 'ollama/a', backups: ['ollama/b', 'openai/paid'] } });
});

test('paid backups need permission, and local-only removes the cloud', () => {
  expect(plan()).toEqual(['ollama/a', 'ollama/b']);
  update({ paidFallback: true });
  expect(plan()).toEqual(['ollama/a', 'ollama/b', 'openai/paid']);
  update({ localOnly: true });
  expect(plan()).toEqual(['ollama/a', 'ollama/b']);
});

test('an empty reading is tried once more, then the backup reads it', async () => {
  readInk.mockResolvedValueOnce(ok('')).mockResolvedValueOnce(ok('')).mockResolvedValueOnce(ok('x=4'));
  const [r] = await readRows([ink], live());
  expect(r).toMatchObject({ text: 'x=4', engine: 'ollama/b' });
  expect(readInk.mock.calls.map((c) => [c[0], c[3]])).toEqual([['ollama/a', false], ['ollama/a', true], ['ollama/b', false]]);
});

test('a refused engine rests instead of being asked again and again', async () => {
  readInk.mockImplementation((e: string) => (e === 'ollama/a' ? Promise.reject(new ProviderError('model', 'gone')) : Promise.resolve(ok('x=4'))));
  await readRows([ink], live());
  await readRows([ink], live());
  expect(readInk.mock.calls.filter((c) => c[0] === 'ollama/a')).toHaveLength(1);
});

test('when everything fails the student is asked, not guessed for', async () => {
  readInk.mockRejectedValue(new ProviderError('network', 'Nothing answered.'));
  expect((await readRows([ink], live()))[0]).toMatchObject({ text: '', error: 'Nothing answered.' });
});

const stroke = (id: string, x: number): Stroke => ({ id, points: Array.from({ length: 9 }, (_, i) => [x + i * 3, i * 5]) });

test('unchanged ink is not read twice and a correction is never overwritten', () => {
  const first = reconcile('p', [stroke('a', 0), stroke('b', 40)], [], []);
  expect(first.changed).toHaveLength(1);
  const ready: Line = { ...first.lines[0], state: 'ready', text: 'x=5', corrected: true };
  expect(reconcile('p', [stroke('a', 0), stroke('b', 40)], [], [ready]).changed).toHaveLength(0);
  const more = reconcile('p', [stroke('a', 0), stroke('b', 40), stroke('c', 80)], [], [ready]);
  expect(more.changed).toHaveLength(1);
  const after = apply(more.lines[0], { text: 'x=8', engine: 'comer', agreed: false, alternatives: [] });
  expect(after).toMatchObject({ text: 'x=5', suggestion: 'x=8' });
});
