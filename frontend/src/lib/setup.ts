/** Connecting a provider, testing it with a real request, and choosing sensible engines. */

import { chat, costsMoney, isLocal, models, ProviderError, type Model } from '../providers';
import { BUILT_IN } from '../recognition/engines';
import { picture } from '../recognition/render';
import { connection, saveConnection, settings, update, type Connection, type EngineRef } from './settings';
import type { Point } from './types';

export interface TestResult {
  ok: boolean;
  note: string;
  models: Model[];
}

/** Lists models only. Nothing is billed and no work is sent. */
export async function testConnection(c: Connection): Promise<TestResult> {
  let result: TestResult;
  try {
    const found = await models(c, true);
    result = found.length ? { ok: true, note: `Connected. ${found.length} ${found.length === 1 ? 'model' : 'models'} available.`, models: found }
      : { ok: false, note: c.kind === 'ollama' ? 'Ollama is running, but no models are downloaded yet.' : 'Connected, but no models are available on this account.', models: [] };
  } catch (error) {
    result = { ok: false, note: (error as Error).message, models: [] };
  }
  const now = connection(c.id) ?? c;
  saveConnection({ ...now, tested: { ok: result.ok, at: Date.now(), note: result.note } });
  return result;
}

/** A written "3 + 4 = 7", used to prove a model really reads pictures. */
const PROBE: Point[][] = [
  [[0, 8], [12, 0], [24, 6], [22, 18], [10, 24], [24, 30], [26, 44], [12, 52], [0, 44]],
  [[50, 26], [80, 26]], [[65, 11], [65, 41]],
  [[120, 0], [104, 34], [136, 34]], [[126, 16], [126, 54]],
  [[160, 20], [190, 20]], [[160, 34], [190, 34]],
  [[212, 2], [240, 2], [222, 54]],
];

export async function testReading(ref: EngineRef): Promise<{ ok: boolean; note: string }> {
  try {
    const { text, ms } = await chat(ref, {
      messages: [{ role: 'user', text: 'Copy the handwritten mathematics in this image. Output only the mathematics.', images: [picture([PROBE], { width: 6, smoothing: false })] }],
      maxTokens: 200, timeoutMs: 120_000,
    });
    const ok = /3\s*\+\s*4\s*=\s*7/.test(text.replace(/[$\\{}]/g, ''));
    return { ok, note: ok ? `It read the test writing correctly in ${(ms / 1000).toFixed(1)} seconds.` : `It answered, but read the test writing as "${text.trim().slice(0, 60)}".` };
  } catch (error) {
    return { ok: false, note: error instanceof ProviderError ? error.message : String(error) };
  }
}

/** Models that did well in our own handwriting tests, best first. See docs/RECOGNITION_RESULTS.md. */
const READERS = [/^gemma-?4.*(31b|26b|27b|12b)/i, /gemini-(3|4)[\w.-]*flash/i, /gemini/i, /gemma-?4/i, /qwen-?3\.[5-9]/i, /claude/i, /^(gpt|o\d)/i];
const WEAK = /qwen3-vl:4b|:(0\.\d|1|2)b|nano|tiny/i;

export interface Advice {
  primary: EngineRef;
  backups: EngineRef[];
  tutor: EngineRef;
  why: string[];
}

export type Profile = 'light' | 'balanced' | 'accurate' | 'private' | 'custom';

/** Picks from what is really connected and says why. Never picks something that costs money by itself. */
export async function recommend(profile: Profile = 'balanced', memory?: number): Promise<Advice> {
  const s = settings();
  const all: { ref: EngineRef; m: Model; local: boolean }[] = [];
  for (const c of s.connections) {
    const found = await models(c).catch(() => []);
    for (const m of found) {
      const local = isLocal(c, m.id) && !m.cloud;
      if (costsMoney(c, m.id) || ((s.localOnly || profile === 'private') && !local)) continue;
      // Leave room for the desktop and the context; bigger models spill into slow memory.
      if (local && memory && m.bytes && m.bytes > memory * 0.85) continue;
      all.push({ ref: `${c.id}/${m.id}`, m, local });
    }
  }
  const rank = (m: Model) => {
    const i = READERS.findIndex((r) => r.test(m.id));
    return (i < 0 ? 50 : i) + (WEAK.test(m.id) ? 100 : 0);
  };
  const readers = all.filter((x) => x.m.vision && rank(x.m) < 100).sort((a, b) => rank(a.m) - rank(b.m) || Number(b.local) - Number(a.local) || (b.m.bytes ?? 0) - (a.m.bytes ?? 0));
  const why: string[] = [];
  if (profile === 'light' || !readers.length) {
    why.push(profile === 'light' ? 'The built-in reader needs very little memory and no graphics card.' : 'No connected model can read images for free, so the built-in reader does the reading.');
    return { primary: BUILT_IN, backups: profile === 'light' ? [] : readers.slice(0, 1).map((r) => r.ref), tutor: tutorFrom(all, profile, why), why };
  }
  const [best, ...rest] = readers;
  why.push(`${best.m.name} reads handwriting${best.local ? ' on this computer' : ''} and is free to use.`);
  why.push('The built-in reader checks it, so a line both read the same way is more trustworthy.');
  const other = rest.find((r) => r.ref.split('/')[0] !== best.ref.split('/')[0]);
  return { primary: best.ref, backups: [BUILT_IN, ...(other ? [other.ref] : [])], tutor: tutorFrom(all, profile, why, best.ref), why };
}

function tutorFrom(all: { ref: EngineRef; m: Model; local: boolean }[], profile: Profile, why: string[], reader?: EngineRef): EngineRef {
  if (!all.length) {
    why.push("MathTutor's own checker gives the help until you connect a model.");
    return '';
  }
  const same = all.find((x) => x.ref === reader);
  // Two large local models would push each other out of memory on every question.
  if (same?.local && profile !== 'accurate') {
    why.push('The same model tutors, because swapping models would make you wait.');
    return same.ref;
  }
  const strong = [...all].sort((a, b) => Number(/flash|pro|27b|31b|26b|35b/i.test(b.m.id)) - Number(/flash|pro|27b|31b|26b|35b/i.test(a.m.id)) || (b.m.bytes ?? 0) - (a.m.bytes ?? 0))[0];
  why.push(`${strong.m.name} is the strongest free tutor available here.`);
  return strong.ref;
}

export function adopt(a: Advice) {
  update((s) => ({ recognition: { ...s.recognition, primary: a.primary, backups: a.backups }, tutor: a.tutor }));
}
