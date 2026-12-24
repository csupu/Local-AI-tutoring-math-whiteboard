/** Tutoring with no AI at all: verdicts, hints and worked steps from the mathematics engine. */

import { math, MathError, type Worked } from '../lib/math';
import type { TutorMode } from '../lib/settings';
import { topic, type TopicId } from '../lib/topics';
import type { Line, Problem } from '../lib/types';
import { display, same } from '../recognition/latex';

export interface Work {
  /** Lines of the problem being discussed, in order. */
  lines: Line[];
  problem?: Problem;
  selected?: string[];
}

export const BY_CHECKER = "MathTutor's checker";

const wrong = (lines: Line[]) => lines.findIndex((l) => l.status === 'incorrect');

export async function solution(work: Work): Promise<Worked | null> {
  if (work.problem) return { steps: work.problem.steps, answer: work.problem.answer };
  const first = work.lines.find((l) => l.text && l.status !== 'unsupported');
  if (!first) return null;
  return math('solve', { latex: first.text }).catch(() => null);
}

/** What to do next from the last correct line, or from the start of the problem. */
async function nextStep(work: Work): Promise<{ note: string; latex: string; last: boolean } | null> {
  const at = wrong(work.lines);
  const good = (at < 0 ? work.lines : work.lines.slice(0, at)).filter((l) => l.status === 'verified' || l.status === 'given');
  for (const from of [good[good.length - 1], good[0]]) {
    if (!from) continue;
    try {
      const { steps } = await math('solve', { latex: from.text });
      const step = steps.find((s) => !same(s.latex, from.text));
      if (step) return { ...step, last: steps[steps.length - 1] === step };
    } catch (error) {
      if (!(error instanceof MathError)) throw error;
    }
  }
  const step = work.problem?.steps[0];
  return step ? { ...step, last: work.problem!.steps.length === 1 } : null;
}

function about(id: TopicId): string {
  const t = topic(id);
  return `**${t.label}.** ${t.idea}\n\n${t.rules.map((r) => `${r.name}:\n$$${r.latex}$$`).join('\n')}\n\nWatch out for: ${t.mistakes[0]}`;
}

function guessTopic(work: Work): TopicId {
  if (work.problem) return work.problem.topic;
  const text = work.lines.map((l) => l.text).join(' ');
  if (/\\int/.test(text)) return 'integrals';
  if (/\\frac\{d/.test(text)) return 'derivatives';
  if (/\\(sin|cos|tan)/.test(text)) return 'trigonometry';
  if (/\\(log|ln)/.test(text)) return 'logarithms';
  if (/\\sqrt/.test(text)) return 'radicals';
  if (/<|>|\\le|\\ge/.test(text)) return 'inequalities';
  if (/\^\{?2/.test(text)) return text.includes('=') ? 'quadratics' : 'factoring';
  if (/\\frac\{[^}]*[a-z]/.test(text)) return 'rational';
  if (/[a-z]/.test(text.replace(/\\[a-z]+/g, ''))) return 'linear';
  return /\\frac/.test(text) ? 'fractions' : 'arithmetic';
}

export function review(lines: Line[]): string {
  const checked = lines.filter((l) => l.status);
  if (!checked.length) return 'There is nothing to check yet. Write or type a line first.';
  const word: Record<string, string> = {
    given: 'Starting point.', verified: 'Correct.', incorrect: 'Not right.', ambiguous: 'Needs a look.', unsupported: 'Not something I can check.', unable: "Couldn't be checked.",
  };
  const rows = checked.map((l, i) => `Line ${i + 1}: ${display(l.text)}\n${l.status === 'verified' || l.status === 'given' ? word[l.status] : ''} ${l.note || (l.status === 'verified' || l.status === 'given' ? '' : word[l.status!])}`.trim());
  const bad = checked.filter((l) => l.status === 'incorrect').length;
  const unsure = checked.filter((l) => l.status !== 'verified' && l.status !== 'given' && l.status !== 'incorrect').length;
  const summary = bad ? `Fix the first line marked wrong, then the rest can be checked again.` : unsure ? 'No mistakes found, but some lines need a look.' : checked.length > 1 ? 'Every step follows from the one before.' : 'Write your next step and I will check it.';
  return `${rows.join('\n\n')}\n\n${summary}`;
}

/** `level` counts hints already given for this line, so each one says a little more. */
export async function offlineReply(mode: TutorMode, work: Work, level: number, reveal: boolean): Promise<string> {
  const { lines, problem } = work;
  const at = wrong(lines);
  const line = lines[at];
  const doubtful = lines.find((l) => l.status === 'ambiguous');

  if (mode === 'concept') return about(guessTopic(work));
  if (mode === 'check' || mode === 'exam') return review(lines);
  if (mode === 'independent') {
    if (at >= 0) return `Not quite. Look again at line ${at + 1}.`;
    return lines.length > 1 ? 'Yes, every step I can check is correct so far.' : 'Write a step and I can tell you.';
  }
  if (mode === 'solution') {
    const worked = await solution(work);
    if (!worked) return "I can't work this one out exactly. Check that the first line was read correctly, or ask an AI tutor.";
    return `${worked.steps.map((s, i) => `${i + 1}. ${s.note}\n$$${s.latex}$$`).join('\n')}${worked.answer ? `\nAnswer:\n$$${worked.answer}$$` : ''}`;
  }
  if (mode === 'mistake' && at < 0) {
    if (doubtful) return doubtful.note ?? 'One line could not be decided.';
    return lines.some((l) => l.status === 'verified') ? "I didn't find a mistake. Every step I could check is correct." : review(lines);
  }
  if (line && mode !== 'steps') {
    const before = lines.slice(0, at).reverse().find((l) => l.status === 'verified' || l.status === 'given');
    if (mode === 'socratic' && level === 0) return `Compare line ${at + 1}, ${display(line.text)}, with the line before it. What did you do to get from one to the other?`;
    if (level === 0 && mode === 'hint') return `Something changed that shouldn't have in line ${at + 1}. Compare it with ${before ? display(before.text) : 'the line above'}.`;
    if (level <= 1 || mode === 'mistake') return `Line ${at + 1}: ${line.note || 'This line does not follow from the one before it.'}`;
  }
  if (!lines.length && !problem) return 'Write or type your problem on the board first. Then I can help with it.';
  if (mode === 'hint' && problem && level < problem.hints.length && at < 0) return problem.hints[level];
  const step = await nextStep(work);
  if (!step) {
    const last = lines[lines.length - 1];
    if (last?.status === 'verified') return 'This looks finished. You could check it by putting your answer into the first line.';
    return "I don't have a step to suggest for this. An AI tutor may be able to help.";
  }
  if (mode === 'steps') return `${step.note}\n$$${step.latex}$$`;
  if (mode === 'socratic' && level < 2) return `What could you do to make the next line simpler? ${level === 1 ? step.note : ''}`.trim();
  return level < 3 || (step.last && !reveal) ? step.note : `${step.note}\n$$${step.latex}$$`;
}
