/** Shapes of the things a student saves. */

import type { TopicId } from './topics';

export type Status = 'given' | 'verified' | 'incorrect' | 'ambiguous' | 'unsupported' | 'unable';

export interface Reading {
  engine: string;
  text: string;
}

export interface Line {
  id: string;
  page: string;
  /** Whiteboard shapes that make up this line, and a fingerprint of their ink. */
  shapes: string[];
  hash: string;
  box: { x: number; y: number; w: number; h: number };
  text: string;
  engine: string;
  /** The student typed or confirmed this text, so no model may replace it. */
  corrected: boolean;
  /** Two engines read it the same way. */
  agreed: boolean;
  alternatives: Reading[];
  /** The ink changed after a correction; this is what a model now reads. */
  suggestion?: string;
  state: 'reading' | 'ready' | 'failed';
  error?: string;
  status?: Status;
  note?: string;
  mistake?: string;
  /** The checker thinks the handwriting may have been misread as something wrong. */
  misread?: string;
  /** Set by the student: this line does, or does not, begin a new problem. */
  start?: boolean;
  /** The mistake already counted in Progress for this ink. */
  counted?: string;
}

export interface Chat {
  id: string;
  role: 'student' | 'tutor';
  text: string;
  at: number;
  /** Who wrote it: a model name, or MathTutor's own step checker. */
  by?: string;
  warning?: string;
  /** The reply gives the answer away in a mode that shouldn't; shown only when asked. */
  hidden?: boolean;
  image?: boolean;
  demo?: string;
  /** The line this help was about, so hints start again for the next one. */
  about?: string;
}

export interface Problem {
  id: string;
  topic: TopicId;
  difficulty: number;
  seed: number;
  prompt: string;
  latex: string;
  kind: string;
  answer: string;
  hints: string[];
  steps: { note: string; latex: string }[];
  choices?: string[];
}

export interface Session {
  id: string;
  title: string;
  topic: string;
  created: number;
  updated: number;
  archived: boolean;
  notes: string;
  pages: number;
  lines: Line[];
  chat: Chat[];
  /** Practice problems opened on this whiteboard. */
  problems: Problem[];
  seconds: number;
  /** Lines to place on a new board the first time it opens. */
  starter?: string[];
}

export interface Activity {
  id: string;
  at: number;
  type: 'attempt' | 'mistake';
  topic?: TopicId;
  difficulty?: number;
  correct?: boolean;
  hints?: number;
  seconds?: number;
  mistake?: string;
  /** Enough to show the problem again. */
  seed?: number;
  answer?: string;
  session?: string;
}

export type Point = [number, number];
export interface Stroke {
  id: string;
  points: Point[];
}

export interface Sample {
  id: string;
  created: number;
  label: string;
  strokes: Point[][];
  /** What each engine read, kept so results can be recomputed. */
  readings: (Reading & { ms: number; error?: string })[];
}
