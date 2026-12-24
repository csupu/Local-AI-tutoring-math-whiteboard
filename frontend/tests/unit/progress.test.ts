import { expect, test } from 'vitest';
import type { Activity } from '../../src/lib/types';
import { byTopic, dueNow, perDay, repeated, suggestedDifficulty } from '../../src/lib/progress';

const DAY = 86_400_000;
const now = new Date(2026, 5, 15, 12).getTime();
const tries = (...right: boolean[]): Activity[] => right.map((correct, i) => ({ id: String(i), at: now - (right.length - i) * 60_000, type: 'attempt', topic: 'linear', correct, difficulty: 1 }));

test('right answers space the next review out, a wrong one brings it back now', () => {
  expect(dueNow(tries(true, true), now)).toHaveLength(0);
  expect(dueNow(tries(true, true), now + 4 * DAY)).toHaveLength(1);
  expect(dueNow(tries(true, false), now)).toHaveLength(1);
});

test('difficulty moves with the last answers only', () => {
  expect(suggestedDifficulty(tries(true, true, true), 'linear', 1)).toBe(2);
  expect(suggestedDifficulty(tries(true, true), 'linear', 1)).toBe(1);
  expect(suggestedDifficulty([], 'linear', 2)).toBe(2);
});

test('counts come from recorded attempts', () => {
  expect(byTopic(tries(true, false, true))[0]).toMatchObject({ attempts: 3, correct: 2 });
  expect(byTopic([])).toEqual([]);
  expect(perDay(tries(true, false), 14, now).at(-1)).toMatchObject({ attempts: 2, correct: 1 });
  const slips = [1, 2].map((i): Activity => ({ id: `m${i}`, at: now, type: 'mistake', mistake: 'sign', session: 's' }));
  expect(repeated(slips)[0]).toMatchObject({ id: 'sign', count: 2 });
  expect(repeated(slips.slice(1))).toEqual([]);
});
