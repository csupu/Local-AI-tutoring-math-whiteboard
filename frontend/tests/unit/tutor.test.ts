import { expect, test, vi } from 'vitest';
import type { Chat, Line } from '../../src/lib/types';

const math = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/math', () => ({ math, MathError: class extends Error {} }));
const { blocks, checkPage } = await import('../../src/tutor/blocks');
const { hintLevel } = await import('../../src/tutor/tutor');
const { offlineReply } = await import('../../src/tutor/offline');

const line = (text: string, y: number, over: Partial<Line> = {}): Line => ({ id: text, page: 'p', shapes: [], hash: text, box: { x: 0, y, w: 100, h: 40 }, text, engine: '', state: 'ready', corrected: false, agreed: false, alternatives: [], ...over });

test('a wide gap or a finished answer starts a new problem', () => {
  expect(blocks([line('2x=8', 0), line('x=4', 60), line('3x=9', 400), line('x=3', 460)]).map((b) => b.length)).toEqual([2, 2]);
  expect(blocks([line('2x=8', 0), line('x=4', 60), line('3y+1=9', 120)]).map((b) => b.length)).toEqual([2, 1]);
  expect(blocks([line('2x=8', 0), line('x=4', 60, { start: true })]).map((b) => b.length)).toEqual([1, 1]);
});

test('a wrong step that another reading would fix is a question, not a mistake', async () => {
  math.mockImplementation((_op: string, { lines }: { lines: string[] }) => Promise.resolve({ steps: lines.map((t, index) => ({ index, status: t === 'x=9' ? 'incorrect' : 'verified', note: '' })) }));
  const [, second] = await checkPage([line('2x=8', 0), line('x=9', 60, { alternatives: [{ engine: 'comer', text: 'x=4' }] })]);
  expect(second).toMatchObject({ status: 'ambiguous', misread: 'x=4' });
});

test('hints get stronger for one line and start again at the next', () => {
  const work = { lines: [line('2x=8', 0), line('x=9', 60, { status: 'incorrect' })] };
  const told = (about: string): Chat => ({ id: about, role: 'tutor', text: '', at: 0, about });
  expect(hintLevel([], work)).toBe(0);
  expect(hintLevel([told('x=9'), told('x=9')], work)).toBe(2);
  expect(hintLevel([told('x=9'), told('old')], work)).toBe(0);
});

test('without AI the first hint points at the line and gives no answer away', async () => {
  const work = { lines: [line('2x=8', 0, { status: 'given' }), line('x=9', 60, { status: 'incorrect', note: 'Divide both sides.' })] };
  const reply = await offlineReply('hint', work, 0, false);
  expect(reply).toContain('line 2');
  expect(reply).not.toContain('x=4');
});
