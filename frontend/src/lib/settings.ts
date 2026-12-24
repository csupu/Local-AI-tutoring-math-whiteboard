/** Preferences. Kept in localStorage so they are ready before the first paint. */

import { useSyncExternalStore } from 'react';

export type TutorMode =
  | 'socratic' | 'hint' | 'mistake' | 'check' | 'steps' | 'solution' | 'concept' | 'independent' | 'exam';
export type ObserveMode = 'silent' | 'errors' | 'guided' | 'manual' | 'continuous';
export type ConnectionKind = 'ollama' | 'chatgpt' | 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'opencode' | 'custom';

export interface Connection {
  id: string;
  kind: ConnectionKind;
  url?: string;
  /** Custom endpoints only. */
  label?: string;
  vision?: boolean;
  context?: number;
  timeout?: number;
  /** Result of the last real test, never assumed. */
  tested?: { ok: boolean; at: number; note: string };
}

/** `connection/model`, or one of the built-in engines. Empty means not chosen. */
export type EngineRef = string;

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  setup: { step: number; done: boolean };
  environment: 'website' | 'local' | 'hybrid' | 'none';
  /** Nothing may leave this computer. */
  localOnly: boolean;
  level: string;
  courses: string[];
  goals: string;
  detail: 'short' | 'normal' | 'thorough';
  difficulty: 1 | 2 | 3;
  style: 'plain' | 'visual' | 'formal';
  revealAnswers: boolean;
  hintsFirst: boolean;
  connections: Connection[];
  recognition: { primary: EngineRef; backups: EngineRef[]; crossCheck: boolean; enhance: boolean; history: boolean };
  tutor: EngineRef;
  reasoner: EngineRef;
  /** Lets an automatic retry use a connection that costs money. */
  paidFallback: boolean;
  observe: { on: boolean; delay: number; mode: ObserveMode; pause: number };
  tutorMode: TutorMode;
  ink: { width: number; imageWidth: number; smoothing: boolean };
  paper: { kind: 'graph' | 'lined' | 'blank'; tint: 'plain' | 'blue' | 'green' | 'yellow' | 'grey' };
  panel: { open: boolean; width: number };
  tutorialDone: boolean;
  sync: boolean;
}

export const LEVELS = [
  'Middle school mathematics', 'Algebra 1', 'Geometry', 'Algebra 2', 'Trigonometry', 'Precalculus',
  'Calculus', 'Statistics', 'College mathematics', 'Something else',
];

export const DEFAULTS: Settings = {
  theme: 'system',
  setup: { step: 0, done: false },
  environment: 'none',
  localOnly: false,
  level: 'Algebra 2',
  courses: [],
  goals: '',
  detail: 'normal',
  difficulty: 1,
  style: 'plain',
  revealAnswers: false,
  hintsFirst: true,
  connections: [],
  recognition: { primary: 'comer', backups: [], crossCheck: true, enhance: true, history: false },
  tutor: '',
  reasoner: '',
  paidFallback: false,
  observe: { on: true, delay: 1500, mode: 'errors', pause: 60 },
  tutorMode: 'socratic',
  ink: { width: 4, imageWidth: 6, smoothing: true },
  paper: { kind: 'graph', tint: 'plain' },
  panel: { open: true, width: 400 },
  tutorialDone: false,
  sync: true,
};

const KEY = 'mathtutor.settings';
const SECRETS = 'mathtutor.keys';

function read<T>(key: string): Partial<T> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>;
  } catch {
    return {};
  }
}

/** Fill gaps left by older versions without touching what the student chose. */
export function complete(saved: Partial<Settings>): Settings {
  const out = { ...DEFAULTS, ...saved };
  for (const key of ['setup', 'recognition', 'observe', 'ink', 'paper', 'panel'] as const) {
    Object.assign(out, { [key]: { ...DEFAULTS[key], ...(saved[key] ?? {}) } });
  }
  return out;
}

let current = complete(read<Settings>(KEY));
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((f) => f());

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      current = complete(read<Settings>(KEY));
      announce();
    }
  });
}

export const settings = (): Settings => current;

export function update(patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)): void {
  current = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) };
  localStorage.setItem(KEY, JSON.stringify(current));
  announce();
}

export function useSettings(): Settings {
  return useSyncExternalStore((f) => {
    listeners.add(f);
    return () => listeners.delete(f);
  }, settings);
}

/** Keys stay in this browser. They are left out of exports and never synced. */
export const secret = (id: string): string => read<Record<string, string>>(SECRETS)[id] ?? '';

export function setSecret(id: string, value: string): void {
  const all = read<Record<string, string>>(SECRETS) as Record<string, string>;
  if (value) all[id] = value;
  else delete all[id];
  localStorage.setItem(SECRETS, JSON.stringify(all));
  announce();
}

export const connection = (id: string): Connection | undefined => current.connections.find((c) => c.id === id);

export function saveConnection(c: Connection): void {
  update((s) => ({
    connections: s.connections.some((x) => x.id === c.id) ? s.connections.map((x) => (x.id === c.id ? c : x)) : [...s.connections, c],
  }));
}

/** Forget a connection, its key, and every place it was chosen. */
export function dropConnection(id: string): void {
  setSecret(id, '');
  const uses = (e: string) => e.startsWith(`${id}/`);
  update((s) => ({
    connections: s.connections.filter((c) => c.id !== id),
    tutor: uses(s.tutor) ? '' : s.tutor,
    reasoner: uses(s.reasoner) ? '' : s.reasoner,
    recognition: {
      ...s.recognition,
      primary: uses(s.recognition.primary) ? '' : s.recognition.primary,
      backups: s.recognition.backups.filter((e) => !uses(e)),
    },
  }));
}
