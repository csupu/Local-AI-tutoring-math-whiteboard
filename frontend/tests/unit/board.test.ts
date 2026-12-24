import { expect, test } from 'vitest';
import { readDemo } from '../../src/tutor/demo';

const board = (json: string) => readDemo(`Look.\n\`\`\`board\n${json}\n\`\`\``);

test('valid drawings pass and anything else is dropped', () => {
  const { items, dropped } = board('[{"do":"equation","latex":"3x = 15"},{"do":"run","code":"alert(1)"},{"do":"mark","line":2,"how":"circle"},{"do":"mark","line":-1}]');
  expect(items.map((i) => i.do)).toEqual(['equation', 'mark']);
  expect(dropped).toBe(2);
});

test('single backslashes in LaTeX are repaired', () => {
  expect(board('[{"do":"equation","latex":"\\frac{1}{2}"}]').items[0]).toMatchObject({ latex: '\\frac{1}{2}' });
});

test('silly ranges and broken blocks are safe', () => {
  expect(board('[{"do":"graph","curves":["x^2"],"x":[5,-5]}]').items[0]).toMatchObject({ x: [-10, 10] });
  expect(board('[{"do":').items).toEqual([]);
  expect(readDemo('No drawing here').items).toEqual([]);
});
