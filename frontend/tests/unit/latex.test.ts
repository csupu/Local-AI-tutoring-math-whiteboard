import { expect, test } from 'vitest';
import { isProse, joinTokens, lookAlike, loneBar, normal, parseReply, problem, same, symbolErrorRate } from '../../src/recognition/latex';

test('replies become one entry per written line', () => {
  expect(parseReply('```latex\n3x + 5 = 20\n3x = 15\n```')).toEqual(['3x + 5 = 20', '3x = 15']);
  expect(parseReply('<think>hmm</think>$x^2$')).toEqual(['x^2']);
  expect(parseReply('\\begin{aligned} 2x &= 8 \\\\ x &= 4 \\end{aligned}')).toEqual(['2x = 8', 'x = 4']);
  expect(parseReply('1. $x=2$\n2. $y=3$')).toEqual(['x=2', 'y=3']);
  expect(parseReply('1.5x = 3')).toEqual(['1.5x = 3']);
});

test('tokens from the built-in reader are joined', () => {
  expect(joinTokens('\\frac { 1 } { 2 } x ^ { 2 }')).toBe('\\frac{1}{2}x^{2}');
  expect(joinTokens('1 2 . 5')).toBe('12.5');
});

test('a lone bar beside a number is a 1, other bars stay', () => {
  expect(loneBar('3 x = | 2')).toBe('3 x =12');
  expect(loneBar('3x=|')).toBe('3x=1');
  expect(loneBar('|x| = 3')).toBe('|x| = 3');
  expect(loneBar('P(A|B)')).toBe('P(A|B)');
});

test('spelling differences are ignored, mathematical ones are not', () => {
  expect(same('\\dfrac{1}{2}', '\\frac 12')).toBe(true);
  expect(same('x^{2}', 'x^2')).toBe(true);
  expect(same('3x+2', '3x-2')).toBe(false);
  expect(normal('a \\leq b')).toBe('a\\leb');
});

test('letters that fit nothing else on the page suggest a misreading', () => {
  expect(lookAlike('X = S', ['2x = 10'])).toBe('x = 5');
  expect(lookAlike('\\sin x = b', ['b + x'])).toBeNull();
  expect(same('1, 2, \\ldots', '1,2,\\cdot\\cdot\\cdot')).toBe(true);
});

test('unusable replies are named', () => {
  expect(problem('')).toBeTruthy();
  expect(problem('x+x+x+x+x+x+x+x+x+x+x+x+')).toBeTruthy();
  expect(problem('The image shows a handwritten equation on paper')).toBeTruthy();
  expect(problem('\\frac{1}{2')).toBeTruthy();
  expect(problem('3x + 5 = 20')).toBeNull();
});

test('sentences and error rates', () => {
  expect(isProse('\\text{Find the slope}')).toBe(true);
  expect(isProse('\\sin x + \\cos x')).toBe(false);
  expect(symbolErrorRate('3x=19', '3x=15')).toBeCloseTo(1 / 5);
  expect(symbolErrorRate('', 'xy')).toBe(1);
});

test('scores count unread lines as wrong and find backups', async () => {
  const { AS_SET_UP, parseSamples, summarize } = await import('../../src/recognition/measure');
  const known = ['x^{2}', '2x', 'y'].map((label) => ({ label, strokes: [[[0, 0]]] as [number, number][][] }));
  const s = summarize(AS_SET_UP, known, [{ text: 'x^2', ms: 5, engine: 'a' }, { text: '2x', ms: 9, engine: 'comer' }, { text: '', ms: 0, error: 'nothing' }], 'a');
  expect(s).toMatchObject({ exact: 1, normalized: 2, failed: 1, fallbacks: 1 });
  expect(s.symbols).toBeCloseTo(1 / 3);
  expect(() => parseSamples('{"app":"x"}')).toThrow();
  expect(parseSamples('{"app":"mathtutor-samples","samples":[{"label":"x","strokes":[[[1,2]]]},{"label":"y","strokes":[["bad"]]}]}')).toHaveLength(1);
});
