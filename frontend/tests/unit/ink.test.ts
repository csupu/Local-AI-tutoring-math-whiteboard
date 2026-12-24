import { expect, test } from 'vitest';
import type { Point, Stroke } from '../../src/lib/types';
import { fingerprint, groupLines } from '../../src/recognition/ink';

const bar = (id: string, x: number, y: number, w: number, h: number): Stroke => {
  const points: Point[] = Array.from({ length: 9 }, (_, i) => [x + (w * i) / 8, y + (h * i) / 8]);
  return { id, points };
};
const ids = (rows: Stroke[][]) => rows.map((r) => r.map((s) => s.id).sort());

test('two rows of writing are two lines', () => {
  const rows = groupLines([bar('a', 0, 0, 20, 40), bar('b', 30, 2, 20, 38), bar('c', 0, 90, 20, 40), bar('d', 30, 92, 20, 38)]);
  expect(ids(rows)).toEqual([['a', 'b'], ['c', 'd']]);
});

test('a fraction stays in one piece', () => {
  expect(ids(groupLines([bar('top', 10, 0, 20, 40), bar('line', 0, 52, 50, 1), bar('bottom', 12, 62, 20, 40)]))).toHaveLength(1);
});

test('an exponent belongs to its line', () => {
  const rows = groupLines([bar('x', 0, 40, 30, 40), bar('two', 34, 22, 12, 18), bar('y', 60, 42, 26, 40)]);
  expect(rows).toHaveLength(1);
});

test('the fingerprint follows the ink, not its place on the board', () => {
  const at = (x: number, y: number) => [bar('a', x, y, 20, 40), bar('b', x + 30, y, 10, 40)];
  expect(fingerprint(at(0, 0))).toBe(fingerprint(at(500, 300)));
  expect(fingerprint(at(0, 0))).not.toBe(fingerprint([bar('a', 0, 0, 20, 40)]));
});
