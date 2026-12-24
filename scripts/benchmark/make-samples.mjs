/**
 * Builds a samples file for Help > Score handwriting readers.
 *   node scripts/benchmark/make-samples.mjs scripted out.json
 *   node scripts/benchmark/make-samples.mjs inkml <folder of .inkml files> out.json
 * The InkML option reads Google's MathWriting files. Their license (CC BY-NC-SA 4.0) does not allow
 * redistribution with this project, so download them yourself and keep the output out of the repository.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { write } from '../../frontend/tests/pen.mjs';

const SCRIPTED = {
  Numbers: ['1234567890', '407', '58'], Variables: ['x+y', 'xy', 'y=x'],
  Fractions: ['\\frac{3}{4}', '\\frac{x+1}{2}', 'x=\\frac{19}{3}'], Exponents: ['x^{2}', '2x^{3}', 'y^{10}'],
  Radicals: ['\\sqrt{16}', '\\sqrt{x+1}', '2\\sqrt{3}'], Negatives: ['-7', 'x=-4', '-3x-5'], Decimals: ['3.14', '0.5x', 'x=2.75'],
  Quadratics: ['x^{2}+2x+1', 'x^{2}-5x+6=0', '2x^{2}=18'], Polynomials: ['x^{3}-4x', '(x+2)(x-3)', '3x^{4}+x-7'],
  Equations: ['3x+5=20', '2(x-1)=8', '4x=x+9'],
};

const SCHOOL = /^(?:[0-9a-zA-Z+\-=<>(),.|!/ {}^_]|\\(?:frac|sqrt|le|ge|ne|pi|cdot|times|pm|sin|cos|tan|log|ln|theta)(?![a-z]))+$/;
export function kindOf(t) {
  if (/\\sqrt/.test(t)) return 'Radicals';
  if (/\\frac/.test(t)) return 'Fractions';
  if (/\d\.\d/.test(t)) return 'Decimals';
  if (/\^/.test(t)) return /\^\{?2\}?.*[+-]|[+-].*\^\{?2/.test(t) ? 'Quadratics and polynomials' : 'Exponents';
  if (/^[\d., ]+$/.test(t)) return 'Numbers';
  if (/=/.test(t)) return 'Equations';
  return /^-|[(=]\s*-/.test(t) ? 'Negatives' : 'Other expressions';
}

function fromInkml(folder) {
  const files = readdirSync(folder, { recursive: true }).map(String).filter((f) => f.endsWith('.inkml')).sort();
  return files.flatMap((f) => {
    const x = readFileSync(join(folder, f), 'utf8');
    const label = x.match(/type="normalizedLabel">([^<]*)/)?.[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    if (!label || label.length > 40 || !SCHOOL.test(label)) return [];
    const strokes = [...x.matchAll(/<trace[^>]*>([^<]*)<\/trace>/g)].map((m) => m[1].split(',').map((p) => p.trim().split(/\s+/).slice(0, 2).map(Number)));
    return [{ label, kind: kindOf(label), strokes }];
  });
}

const [how, a, b] = process.argv.slice(2);
const samples = how === 'scripted' ? Object.entries(SCRIPTED).flatMap(([kind, all]) => all.map((label, i) => ({ label, kind, strokes: write(label, i + 1, 60) })))
  : how === 'inkml' && b ? fromInkml(a) : null;
if (!samples) throw new Error('Use: scripted <out.json>, or inkml <folder> <out.json>');
writeFileSync(how === 'scripted' ? a : b, JSON.stringify({ app: 'mathtutor-samples', source: how, samples }));
console.log(`${samples.length} lines`);
