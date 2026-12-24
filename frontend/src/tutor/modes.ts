import type { ObserveMode, TutorMode } from '../lib/settings';

export const MODES: Record<TutorMode, { label: string; about: string; ask: string; reveals: boolean }> = {
  socratic: { label: 'Guide me with questions', about: 'Asks one question at a time.', ask: 'Ask me a question that moves me forward', reveals: false },
  hint: { label: 'Hints only', about: 'Each hint says a little more than the last.', ask: 'Give me a hint', reveals: false },
  mistake: { label: 'Explain my mistake', about: 'Finds the first wrong step and explains why.', ask: 'What went wrong?', reveals: false },
  check: { label: 'Check my work', about: 'Goes through every step.', ask: 'Check my work', reveals: false },
  steps: { label: 'Step by step', about: 'Shows the next step, one at a time.', ask: 'Show the next step', reveals: false },
  solution: { label: 'Full solution', about: 'Works the whole problem out.', ask: 'Show the full solution', reveals: true },
  concept: { label: 'Explain the idea', about: 'Explains the topic without solving your problem.', ask: 'Explain the idea behind this', reveals: false },
  independent: { label: 'Let me try alone', about: 'Stays quiet until you ask.', ask: 'Am I on the right track?', reveals: false },
  exam: { label: 'Exam conditions', about: 'No help or marks until you finish.', ask: 'Finish and check everything', reveals: false },
};

export const OBSERVE: Record<ObserveMode, { label: string; about: string }> = {
  silent: { label: 'Read only', about: 'Reads your writing without marking it.' },
  errors: { label: 'Mark steps', about: 'Puts a tick, cross or question mark beside each line.' },
  guided: { label: 'Mark and hint', about: 'Also offers a hint when a mistake is still there after a while.' },
  continuous: { label: 'Tutor as I work', about: 'Also comments on progress. Uses your tutor model only if it is free.' },
  manual: { label: 'Only when I ask', about: 'Nothing happens until you press Read my work.' },
};
