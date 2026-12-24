/** Everything on the Progress page is worked out here from recorded attempts. Nothing is estimated. */

import { MISTAKES, TOPIC_IDS, type TopicId } from './topics';
import type { Activity } from './types';

const DAY = 86_400_000;
/** Days until the next review after 1, 2, 3… right answers in a row without hints. */
const WAIT = [1, 3, 7, 14, 30];

export interface TopicProgress {
  topic: TopicId;
  attempts: number;
  correct: number;
  hints: number;
  seconds: number;
  last: number;
  streak: number;
  due: number;
  /** Highest difficulty answered correctly. */
  level: number;
}

const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);

export function byTopic(all: Activity[]): TopicProgress[] {
  const tries = all.filter((a) => a.type === 'attempt' && a.topic).sort((a, b) => a.at - b.at);
  return TOPIC_IDS.flatMap((topic) => {
    const mine = tries.filter((a) => a.topic === topic);
    if (!mine.length) return [];
    let streak = 0;
    for (const a of mine) streak = a.correct ? (a.hints ? streak : streak + 1) : 0;
    const last = mine[mine.length - 1];
    const wait = last.correct ? WAIT[Math.min(Math.max(streak, 1), WAIT.length) - 1] : 0;
    return [{
      topic, streak, last: last.at, attempts: mine.length,
      correct: mine.filter((a) => a.correct).length,
      hints: mine.reduce((n, a) => n + (a.hints ?? 0), 0),
      seconds: mine.reduce((n, a) => n + (a.seconds ?? 0), 0),
      due: wait ? midnight(last.at) + wait * DAY : last.at,
      level: Math.max(0, ...mine.filter((a) => a.correct).map((a) => a.difficulty ?? 1)),
    }];
  });
}

export const dueNow = (all: Activity[], now = Date.now()): TopicProgress[] => byTopic(all).filter((t) => t.due <= now).sort((a, b) => a.due - b.due);

/** Mistakes made at least twice, most frequent first. */
export function repeated(all: Activity[], since = 0): { id: string; label: string; count: number; topic?: TopicId }[] {
  const counts = new Map<string, number>();
  for (const a of all) if (a.mistake && a.at >= since) counts.set(a.mistake, (counts.get(a.mistake) ?? 0) + 1);
  return [...counts].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, count, ...(MISTAKES[id] ?? MISTAKES.other) }));
}

export function perDay(all: Activity[], days: number, now = Date.now()): { day: number; attempts: number; correct: number }[] {
  const start = new Date(midnight(now));
  return Array.from({ length: days }, (_, i) => {
    // Calendar days, so a clock change does not shift the bars.
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() - (days - 1 - i)).getTime();
    const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() - (days - 2 - i)).getTime();
    const here = all.filter((a) => a.type === 'attempt' && a.at >= day && a.at < next);
    return { day, attempts: here.length, correct: here.filter((a) => a.correct).length };
  });
}

/** Difficulty to offer next: up after three right in a row, down after two wrong. */
export function suggestedDifficulty(all: Activity[], topic: TopicId, fallback: number): number {
  const mine = all.filter((a) => a.type === 'attempt' && a.topic === topic).sort((a, b) => b.at - a.at);
  if (!mine.length) return fallback;
  const now = mine[0].difficulty ?? fallback;
  const same = mine.filter((a) => a.difficulty === now);
  if (same.length >= 3 && same.slice(0, 3).every((a) => a.correct && !a.hints)) return Math.min(3, now + 1);
  if (same.length >= 2 && same.slice(0, 2).every((a) => !a.correct)) return Math.max(1, now - 1);
  return now;
}
