import { useEffect, useMemo, useRef, useState } from 'react';
import { newSession } from '../lib/data';
import { math } from '../lib/math';
import { dueNow, repeated, suggestedDifficulty } from '../lib/progress';
import { useSettings } from '../lib/settings';
import { put, uid, useList } from '../lib/store';
import { isTopic, TOPIC_IDS, topic as entry, type TopicId } from '../lib/topics';
import type { Activity, Problem } from '../lib/types';
import { Button, Choices, Notice, Select, Toggle } from '../ui/kit';
import MathInput from '../ui/MathInput';
import MathText from '../ui/MathText';
import { go } from '../ui/router';

type Kind = 'topic' | 'mixed' | 'review' | 'mistakes';
interface Plan {
  topics: TopicId[];
  difficulty: number;
  adapt: boolean;
  count: number;
  choices: boolean;
  /** Seconds for the whole set, or 0. */
  limit: number;
}

const seed = () => Math.floor(Math.random() * 2 ** 31);

export default function Practice({ start }: { start?: string }) {
  const s = useSettings();
  const all = useList<Activity>('activity');
  const [kind, setKind] = useState<Kind>('topic');
  const [chosen, setChosen] = useState<TopicId>(start && isTopic(start) ? start : (TOPIC_IDS.find((t) => entry(t).course === s.level) ?? 'linear'));
  const [difficulty, setDifficulty] = useState<number>(0);
  const [count, setCount] = useState(5);
  const [choices, setChoices] = useState(false);
  const [timed, setTimed] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const due = useMemo(() => dueNow(all ?? []), [all]);
  const slips = useMemo(() => repeated(all ?? []).filter((m) => m.topic), [all]);
  if (!all) return <main className="loading">Loading…</main>;
  if (plan) return <Run plan={plan} history={all} onEnd={() => setPlan(null)} />;

  const seen = TOPIC_IDS.filter((t) => all.some((a) => a.topic === t));
  const course = TOPIC_IDS.filter((t) => entry(t).course === s.level);
  const topics = kind === 'topic' ? [chosen] : kind === 'review' ? due.map((d) => d.topic) : kind === 'mistakes' ? [...new Set(slips.map((m) => m.topic!))] : seen.length > 2 ? seen : course.length ? course : TOPIC_IDS;
  return (
    <main className="page">
      <h1>Practice</h1>
      <p className="lead">Every problem and answer is worked out exactly by MathTutor, with no AI involved.</p>
      <form className="practice-setup" onSubmit={(e) => {
        e.preventDefault();
        setPlan({ topics, difficulty: difficulty || s.difficulty, adapt: difficulty === 0, count, choices, limit: timed ? count * 90 : 0 });
      }}>
        <Choices label="What would you like to do?" value={kind} onChange={setKind} options={[
          { value: 'topic', title: 'Practice one topic' },
          { value: 'mixed', title: 'Mixed review', body: seen.length > 2 ? 'Topics you have practiced before, shuffled.' : `Topics from ${course.length ? s.level : 'every course'}, shuffled.` },
          { value: 'review', title: 'Review what is due', body: due.length ? due.map((d) => entry(d.topic).label).join(', ') : 'Nothing is due. Topics come back 1, 3, 7, 14 and 30 days after you get them right.', disabled: !due.length },
          { value: 'mistakes', title: 'Work on repeated mistakes', body: slips.length ? slips.map((m) => `${m.label} (${m.count})`).join(', ') : 'You have no repeated mistakes on record yet.', disabled: !slips.length },
        ]} />
        <div className="stack">
          {kind === 'topic' && (
            <label className="field">Topic
              <select value={chosen} onChange={(e) => setChosen(e.target.value as TopicId)}>
                {[...new Set(TOPIC_IDS.map((t) => entry(t).course))].map((c) => <optgroup key={c} label={c}>{TOPIC_IDS.filter((t) => entry(t).course === c).map((t) => <option key={t} value={t}>{entry(t).label}</option>)}</optgroup>)}
              </select>
            </label>
          )}
          <Select label="Difficulty" value={difficulty} options={[[0, 'Adjust to how I do'], [1, 'Easier'], [2, 'Medium'], [3, 'Harder']]} onChange={setDifficulty} />
          <Select label="Number of problems" value={count} options={[[3, '3'], [5, '5'], [10, '10'], [20, '20']]} onChange={setCount} />
          <Toggle label="Multiple choice" hint="Used where the topic has sensible wrong answers." value={choices} onChange={setChoices} />
          <Toggle label="Timed" hint={`${Math.round((count * 90) / 60)} minutes for the whole set.`} value={timed} onChange={setTimed} />
          <Button kind="main" type="submit" disabled={!topics.length}>Start</Button>
        </div>
      </form>
    </main>
  );
}

interface Done {
  problem: Problem;
  correct: boolean;
  answer: string;
  hints: number;
}

function Run({ plan, history, onEnd }: { plan: Plan; history: Activity[]; onEnd: () => void }) {
  const [problem, setProblem] = useState<Problem | null>(null);
  const [answer, setAnswer] = useState('');
  const [hints, setHints] = useState(0);
  const [verdict, setVerdict] = useState<{ status: string; note: string } | null>(null);
  const [solved, setSolved] = useState(false);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState<Done[]>([]);
  const [error, setError] = useState('');
  const [left, setLeft] = useState(plan.limit);
  const began = useRef(Date.now());
  const logged = useRef(false);
  const latest = useRef(history);
  latest.current = history;
  const over = done.length >= plan.count || (plan.limit > 0 && left <= 0);

  const next = async (n: number) => {
    setProblem(null);
    setError('');
    const topic = plan.topics[n % plan.topics.length];
    const difficulty = plan.adapt ? suggestedDifficulty(latest.current, topic, plan.difficulty) : plan.difficulty;
    try {
      setProblem(await math('generate', { topic, difficulty, seed: seed(), choices: plan.choices }));
      setAnswer('');
      setHints(0);
      setVerdict(null);
      setSolved(false);
      setShown(false);
      logged.current = false;
      began.current = Date.now();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) void next(0);
    started.current = true;
  });
  useEffect(() => {
    if (!plan.limit || over) return;
    const end = Date.now() + left * 1000;
    const t = setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 500);
    return () => clearInterval(t);
    // The end time is fixed when the set starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.limit, over]);

  /** Only the first answer counts, so Progress shows what the student could do unaided. */
  const log = (p: Problem, correct: boolean, given: string, mistake?: string) => {
    if (logged.current) return;
    logged.current = true;
    const id = uid();
    const a: Activity = { id, at: Date.now(), type: 'attempt', topic: p.topic, difficulty: p.difficulty, seed: p.seed, correct, hints, answer: given, mistake: correct ? undefined : mistake, seconds: Math.min(1800, Math.round((Date.now() - began.current) / 1000)) };
    void put('activity', id, a);
    setDone((d) => [...d, { problem: p, correct, answer: given, hints }]);
  };
  const submit = async (given: string) => {
    if (!problem) return;
    try {
      const r = await math('grade', { problem, answer: given });
      const right = r.status === 'verified';
      setVerdict(r);
      if (r.status === 'unsupported' || r.status === 'unable' || r.status === 'ambiguous') return;
      setSolved(right);
      log(problem, right, given, r.mistake);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // `done` grows as soon as a problem is answered; stay on it until the student moves on.
  const [closing, setClosing] = useState(false);
  if (over && (closing || (plan.limit > 0 && left <= 0))) {
    const right = done.filter((d) => d.correct).length;
    return (
      <main className="page">
        <h1>{done.length ? `${right} of ${done.length} right first time` : 'Time is up'}</h1>
        {plan.limit > 0 && left <= 0 && done.length < plan.count && <p>The time ran out with {plan.count - done.length} left.</p>}
        <ol className="results">
          {done.map((d) => (
            <li key={d.problem.id + d.problem.seed}>
              <MathText text={`${d.problem.prompt} $${d.problem.latex}$`} />
              <p>{d.correct ? 'Right' : <>You wrote <MathText text={d.answer ? `$${d.answer}$` : 'nothing'} />. The answer is <MathText text={`$${d.problem.answer}$`} />.</>}{d.hints ? ` ${d.hints} ${d.hints === 1 ? 'hint' : 'hints'} used.` : ''}</p>
            </li>
          ))}
        </ol>
        <div className="row"><Button kind="main" onClick={onEnd}>Practice again</Button><a className="button plain" href="#/progress">See my progress</a></div>
      </main>
    );
  }

  const number = Math.min(plan.count, done.length + (logged.current ? 0 : 1));
  return (
    <main className="page practice">
      <div className="row between"><p>Problem {number} of {plan.count}</p>{plan.limit > 0 && <p role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left</p>}<Button kind="quiet" onClick={onEnd}>Stop practicing</Button></div>
      {error && <Notice kind="bad">{error} <Button onClick={() => void next(done.length)}>Try again</Button></Notice>}
      {!problem && !error && <p>Preparing a problem…</p>}
      {problem && (
        <>
          <p className="topic-name">{entry(problem.topic).label}, {['', 'easier', 'medium', 'harder'][problem.difficulty]}</p>
          <h1 className="problem"><MathText text={problem.prompt} /></h1>
          <div className="problem-math"><MathText text={`$$${problem.latex}$$`} /></div>
          {problem.choices
            ? <div className="options" role="group" aria-label="Answers">{problem.choices.map((c) => <Button key={c} disabled={solved || shown} className={answer === c && verdict ? (solved ? 'right' : 'wrong') : ''} onClick={() => (setAnswer(c), void submit(c))}><MathText text={`$${c}$`} /></Button>)}</div>
            : <MathInput label="Your answer" action="Check" value={answer} onChange={setAnswer} onSubmit={() => void submit(answer)} busy={solved || shown} autoFocus />}
          {verdict && <Notice kind={solved ? 'good' : verdict.status === 'incorrect' ? 'bad' : 'warn'}>{solved ? 'Right. ' : verdict.status === 'incorrect' ? 'Not quite. ' : ''}<MathText text={solved ? '' : verdict.note} /></Notice>}
          {hints > 0 && <ul className="hints">{problem.hints.slice(0, hints).map((h) => <li key={h}><MathText text={h} /></li>)}</ul>}
          {shown && <div className="worked"><h2>Solution</h2><ol>{problem.steps.map((st, i) => <li key={i}><MathText text={`${st.note}\n$$${st.latex}$$`} /></li>)}</ol><p>Answer: <MathText text={`$${problem.answer}$`} /></p></div>}
          <div className="row">
            {(solved || shown) ? <Button kind="main" onClick={() => (done.length >= plan.count ? setClosing(true) : void next(done.length))}>{done.length >= plan.count ? 'See results' : 'Next problem'}</Button> : (
              <>
                {hints < problem.hints.length && <Button onClick={() => setHints(hints + 1)}>{hints ? 'Another hint' : 'Hint'}</Button>}
                <Button onClick={() => (log(problem, false, answer), setShown(true))}>Show the solution</Button>
                <Button icon="board" onClick={() => void openOnBoard(problem)}>Work on the whiteboard</Button>
              </>
            )}
          </div>
        </>
      )}
    </main>
  );
}

export async function openOnBoard(problem: Problem) {
  go(`/board/${await newSession({ title: `${entry(problem.topic).label} practice`, topic: entry(problem.topic).label, problems: [problem], starter: [problem.latex] })}`);
}
