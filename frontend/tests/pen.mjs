/** A plain pen alphabet that writes like a tidy, slightly shaky hand. Scripted, so never report it as human writing. */

const arc = (cx, cy, rx, ry, a, b, n = 14) => Array.from({ length: n + 1 }, (_, i) => {
  const t = ((a + ((b - a) * i) / n) * Math.PI) / 180;
  return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
});

/** symbol: [width, strokes], on a square where y runs down from 0 to 1. */
const SYMBOLS = {
  0: [0.55, [arc(0.27, 0.5, 0.26, 0.5, -80, 290, 22)]],
  1: [0.12, [[[0.06, 0], [0.07, 0.5], [0.05, 1]]]],
  2: [0.55, [[...arc(0.27, 0.27, 0.25, 0.27, 190, 390, 12), [0.3, 0.7], [0.03, 0.98], [0.55, 0.97]]]],
  3: [0.5, [[...arc(0.22, 0.25, 0.24, 0.25, 210, 430, 12), ...arc(0.22, 0.74, 0.27, 0.26, 280, 500, 12)]]],
  4: [0.6, [[[0.3, 0], [0.15, 0.35], [0.02, 0.62], [0.6, 0.6]], [[0.43, 0.3], [0.42, 0.65], [0.4, 1]]]],
  5: [0.5, [[[0.1, 0.02], [0.07, 0.4], ...arc(0.2, 0.69, 0.29, 0.3, 250, 500, 14)], [[0.1, 0.02], [0.5, 0]]]],
  6: [0.5, [[[0.4, 0], [0.2, 0.25], [0.05, 0.55], ...arc(0.26, 0.73, 0.22, 0.26, 180, -180, 18)]]],
  7: [0.5, [[[0.02, 0.03], [0.5, 0.02], [0.35, 0.4], [0.18, 1]]]],
  8: [0.5, [[...arc(0.25, 0.24, 0.2, 0.23, -30, -270, 14), ...arc(0.25, 0.74, 0.24, 0.26, -90, 270, 18), ...arc(0.25, 0.24, 0.2, 0.23, 90, -30, 8)]]],
  9: [0.5, [[...arc(0.25, 0.27, 0.22, 0.26, 0, -360, 18), [0.46, 0.5], [0.4, 1]]]],
  x: [0.55, [[[0.02, 0.42], [0.2, 0.62], [0.36, 0.85], [0.52, 1]], [[0.5, 0.42], [0.3, 0.68], [0.05, 1]]]],
  y: [0.5, [[[0.03, 0.42], [0.1, 0.7], [0.25, 0.8]], [[0.48, 0.42], [0.3, 0.85], [0.1, 1.35]]]],
  '+': [0.5, [[[0.02, 0.58], [0.25, 0.57], [0.5, 0.58]], [[0.26, 0.33], [0.25, 0.6], [0.25, 0.84]]]],
  '-': [0.45, [[[0.02, 0.58], [0.2, 0.57], [0.45, 0.58]]]],
  '=': [0.5, [[[0.02, 0.46], [0.25, 0.45], [0.5, 0.46]], [[0.02, 0.7], [0.25, 0.7], [0.5, 0.69]]]],
  '(': [0.25, [arc(0.35, 0.5, 0.3, 0.62, 250, 110, 12)]],
  ')': [0.25, [arc(-0.08, 0.5, 0.3, 0.62, -70, 70, 12)]],
  '.': [0.1, [[[0.03, 0.97], [0.06, 0.99], [0.04, 1]]]],
};

const width = (strokes) => Math.max(...strokes.flat().map((p) => p[0]));
const shift = (strokes, dx, dy) => strokes.map((s) => s.map(([x, y]) => [x + dx, y + dy]));

/** Pen strokes for simple math: digits, x, y, + - = ( ) . and ^{…}, \frac{…}{…}, \sqrt{…}. `h` is the symbol height. */
export function write(latex, seed = 0, h = 46) {
  let r = seed + 1;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647 - 0.5;
  const bar = (x0, x1, y) => [x0, (x0 + x1) / 2, x1].map((x) => [x, y + rnd() * h * 0.03]);

  const line = (text, size) => {
    const out = [];
    let x = 0, i = 0;
    const group = () => {
      if (text[i] !== '{') return text[i++];
      const from = ++i;
      for (let depth = 1; depth; i += 1) depth += text[i] === '{' ? 1 : text[i] === '}' ? -1 : 0;
      return text.slice(from, i - 1);
    };
    while (i < text.length) {
      if (text[i] === ' ') i += 1;
      else if (text[i] === '^') {
        i += 1;
        const power = line(group(), size * 0.55);
        out.push(...shift(power, x - size * 0.14, -size * 0.25));
        x += width(power) + size * 0.1;
      } else if (text.startsWith('\\frac', i)) {
        i += 5;
        const top = line(group(), size * 0.8), bottom = line(group(), size * 0.8);
        const w = Math.max(width(top), width(bottom)) + size * 0.2;
        out.push(...shift(top, x + (w - width(top)) / 2, -size * 0.45), bar(x, x + w, size * 0.55), ...shift(bottom, x + (w - width(bottom)) / 2, size * 0.72));
        x += w + size * 0.24;
      } else if (text.startsWith('\\sqrt', i)) {
        i += 5;
        const inside = line(group(), size * 0.85), w = width(inside);
        out.push([[x, size * 0.6], [x + size * 0.12, size * 0.55], [x + size * 0.25, size * 1.02], [x + size * 0.42, -size * 0.08], [x + size * 0.6 + w, -size * 0.1]]);
        out.push(...shift(inside, x + size * 0.5, size * 0.12));
        x += w + size * 0.8;
      } else {
        const [w, strokes] = SYMBOLS[text[i++]];
        const k = size * (1 + rnd() * 0.1), dy = rnd() * size * 0.06;
        for (const s of strokes) {
          const fine = s.flatMap(([a, b], n) => (n ? [0.25, 0.5, 0.75, 1].map((t) => [s[n - 1][0] + (a - s[n - 1][0]) * t, s[n - 1][1] + (b - s[n - 1][1]) * t]) : [[a, b]]));
          out.push(fine.map(([a, b]) => [x + a * k + rnd(), dy + b * k + rnd()]));
        }
        x += w * k + size * 0.24;
      }
    }
    return out;
  };
  return line(latex, h);
}

/** Draw strokes on a Playwright page with the mouse. */
export async function draw(page, strokes, x0, y0) {
  for (const s of strokes) {
    await page.mouse.move(x0 + s[0][0], y0 + s[0][1]);
    await page.mouse.down();
    for (const [x, y] of s.slice(1)) await page.mouse.move(x0 + x, y0 + y);
    await page.mouse.up();
  }
}
