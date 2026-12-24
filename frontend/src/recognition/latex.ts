/** Cleans up what models send back and compares readings. Never changes the mathematics. */

const WORDY = /^(the |this |here |sure|i |i'm |sorry|it |there |note)|(image|handwrit|transcri|cannot|can't|unable|illegible|blank|no text)/i;

/** Turn a model's reply into one LaTeX string per written line. */
export function parseReply(raw: string): string[] {
  let t = raw.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```[a-z]*\n?/gi, '').trim();
  t = t.replace(/\\begin\{(aligned|align\*?|array|gathered|gather\*?|cases|split)\}(\{[^}]*\})?/g, '').replace(/\\end\{(aligned|align\*?|array|gathered|gather\*?|cases|split)\}/g, '');
  t = t.replace(/\\\\(?=\s|$)/g, '\n');
  return t.split('\n').map(cleanLine).filter(Boolean);
}

export function cleanLine(line: string): string {
  let t = line.trim();
  t = t.replace(/^\s*(?:[-*•]\s+(?=[$\\])|line\s*\d+\s*[:.)]\s*|\d+[.)]\s+(?=[$\\]))/i, '');
  t = t.replace(/^\\\[|\\\]$|^\\\(|\\\)$/g, '').replace(/\$/g, '').replace(/&/g, '');
  t = t.replace(/\\displaystyle|\\left(?=[([|.\\])|\\right(?=[)\]|.\\])/g, '').replace(/\\[,;!]/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

/** Small vocabularies write tokens apart: `\frac { 1 } { 2 }`. */
export function joinTokens(tokens: string): string {
  return tokens
    .replace(/\s*([{}^_])\s*/g, '$1')
    .replace(/(\\[a-zA-Z]+)\s+(?![a-zA-Z])/g, '$1')
    .replace(/(\d)\s+(?=[\d.])/g, '$1').replace(/(\.)\s+(?=\d)/g, '$1')
    .replace(/\\(?:lt|gt)(?![a-z])/g, (m) => (m === '\\lt' ? '<' : '>'))
    .replace(/\s+/g, ' ')
    .trim();
}

/** One upright bar beside a number or after an operator can't be an absolute value: it is a handwritten 1. `P(A|B)` stays. */
export const loneBar = (t: string): string => ((t.match(/\|/g)?.length ?? 0) === 1 ? t.replace(/\s*(?<=[=+\-<>\d]\s*)\|(?!_)\s*|\|\s*(?=\d)/, '1') : t);

/** Two readings that differ only in spelling become the same string. */
export function normal(latex: string): string {
  let t = latex.replace(/\\(left|right|displaystyle|limits|quad|qquad)(?![a-zA-Z])/g, '').replace(/\\[,;! ]/g, '');
  for (let i = 0; i < 3; i += 1) t = t.replace(/\\(?:mathrm|text|operatorname|mathbf|mathit|textbf|mathcal)\{([^{}]*)\}/g, '$1');
  t = t.replace(/\\[dt]frac/g, '\\frac').replace(/\\leq(?![a-z])/g, '\\le').replace(/\\geq(?![a-z])/g, '\\ge').replace(/\\neq(?![a-z])/g, '\\ne')
    .replace(/\\lt(?![a-z])/g, '<').replace(/\\gt(?![a-z])/g, '>').replace(/\\(?:ast|cdotp)(?![a-z])/g, '\\cdot')
    .replace(/\\(?:ldots|cdots|dots)(?![a-z])|(?:\\cdot\s*){3}|\.{3}/g, '\\ldots').replace(/\\gg(?![a-z])/g, '>>').replace(/\\ll(?![a-z])/g, '<<')
    .replace(/\\lvert|\\rvert|\\vert|\\mid(?![a-z])/g, '|').replace(/\\([{}])/g, '\\$1')
    .replace(/\\(sin|cos|tan|sec|csc|cot|log|ln|lim)(?![a-z])/g, '$1')
    .replace(/[−–]/g, '-').replace(/×/g, '\\times').replace(/÷/g, '\\div').replace(/·/g, '\\cdot').replace(/²/g, '^2').replace(/³/g, '^3')
    .replace(/≤/g, '\\le').replace(/≥/g, '\\ge').replace(/≠/g, '\\ne').replace(/π/g, '\\pi').replace(/√/g, '\\sqrt');
  t = t.replace(/\s+/g, '');
  t = t.replace(/\\frac(\d)(\d)/g, '\\frac{$1}{$2}').replace(/\\sqrt([a-zA-Z0-9])/g, '\\sqrt{$1}');
  for (let i = 0; i < 2; i += 1) t = t.replace(/([\^_])\{([^{}\\])\}/g, '$1$2');
  return t;
}

export const same = (a: string, b: string): boolean => normal(a) === normal(b);

/** Why a reply can't be a transcription, or null if it looks usable. */
export function problem(text: string): string | null {
  const t = text.trim();
  if (!t) return 'The model read nothing.';
  if (t.length > 400) return 'The model wrote far more than one line.';
  if (/(.{1,12})\1{7,}/.test(t)) return 'The model repeated itself.';
  if (WORDY.test(t.replace(/\\text\{|\}/g, '')) && t.split(' ').length > 5) return 'The model described the image instead of reading it.';
  const depth = [...t.replace(/\\[{}]/g, '')].reduce((d, c) => (d < 0 ? d : c === '{' ? d + 1 : c === '}' ? d - 1 : d), 0);
  return depth ? 'The reading has unmatched parentheses.' : null;
}

const TWINS: Record<string, string> = { l: '1', I: '1', '|': '1', O: '0', o: '0', S: '5', s: '5', z: '2', Z: '2', g: '9', q: '9', b: '6', B: '8' };

/** The same line with letters that appear nowhere else in the problem swapped for what they are often mistaken for. */
export function lookAlike(text: string, others: string[]): string | null {
  const letters = (t: string) => new Set(t.replace(/\\[a-zA-Z]+/g, ' ').match(/[a-zA-Z]/g) ?? []);
  const known = letters(others.join(' '));
  const swapped = text.replace(/\\[a-zA-Z]+|[a-zA-Z]/g, (c) => {
    if (c.length > 1 || known.has(c)) return c;
    const other = c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase();
    return known.has(other) ? other : (TWINS[c] ?? c);
  });
  return swapped === text ? null : swapped;
}

/** Mostly words rather than mathematics. */
export function isProse(text: string): boolean {
  const plain = text.replace(/\\text\{([^}]*)\}/g, ' $1 ');
  const words = plain.replace(/\\[a-zA-Z]+/g, ' ').match(/[A-Za-z]{3,}/g) ?? [];
  return words.filter((w) => !/^(sin|cos|tan|log|sec|csc|cot|lim)$/.test(w)).length >= 2 && !/[=<>^]/.test(plain);
}

/** Text for MathText: mathematics goes between dollar signs, sentences don't. */
export const display = (text: string): string => (isProse(text) ? text.replace(/\\text\{([^}]*)\}/g, '$1') : `$${text}$`);

/** Edits needed to turn one reading into the other, over the length of the correct one. */
export function symbolErrorRate(read: string, truth: string): number {
  const split = (s: string) => normal(s).match(/\\[a-zA-Z]+|./g) ?? [];
  const a = split(read), b = split(truth);
  let row = b.map((_, j) => j + 1);
  row.unshift(0);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, j) => next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (x === y ? 0 : 1))));
    row = next;
  });
  return b.length ? row[b.length] / b.length : a.length ? 1 : 0;
}
