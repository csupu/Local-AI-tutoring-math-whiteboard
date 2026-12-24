import { useEffect, useState } from 'react';
import { math, type Worked } from '../lib/math';
import { useSettings } from '../lib/settings';
import { TOPIC_IDS, topic, type TopicId } from '../lib/topics';
import { newSession } from '../lib/data';
import { Button, Notice } from '../ui/kit';
import MathText from '../ui/MathText';
import { go } from '../ui/router';

export function Library() {
  const { level } = useSettings();
  const [find, setFind] = useState('');
  const courses = [...new Set(TOPIC_IDS.map((t) => topic(t).course))].sort((a, b) => Number(b === level) - Number(a === level));
  const match = (t: TopicId) => `${topic(t).label} ${topic(t).idea}`.toLowerCase().includes(find.toLowerCase());
  const shown = courses.map((c) => ({ c, topics: TOPIC_IDS.filter((t) => topic(t).course === c && match(t)) })).filter((x) => x.topics.length);
  return (
    <main className="page">
      <h1>Learning library</h1>
      <input type="search" aria-label="Search topics" placeholder="Search topics" value={find} onChange={(e) => setFind(e.target.value)} />
      {shown.map(({ c, topics }) => (
        <section key={c}><h2>{c}</h2>
          <ul className="topic-list">{topics.map((t) => <li key={t}><a href={`#/library/${t}`}><strong>{topic(t).label}</strong><span><MathText text={topic(t).idea.split(/(?<=\.)\s/)[0]} /></span></a></li>)}</ul>
        </section>
      ))}
      {!shown.length && <p>No topic matches "{find}".</p>}
    </main>
  );
}

export function Topic({ id }: { id: TopicId }) {
  const t = topic(id);
  const [example, setExample] = useState<{ latex: string; prompt: string; worked: Worked } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setExample(null);
    setError('');
    const load = async () => {
      if (t.example) return { latex: t.example, prompt: t.example.includes('=') || t.example.includes('<') ? 'Solve' : 'Factor', worked: await math('solve', { latex: t.example }) };
      const p = await math('generate', { topic: id, difficulty: 1, seed: 12 });
      return { latex: p.latex, prompt: p.prompt, worked: { steps: p.steps, answer: p.answer } };
    };
    load().then((e) => live && setExample(e), (e: Error) => live && setError(e.message));
    return () => void (live = false);
  }, [id, t.example]);
  return (
    <main className="page">
      <p><a href="#/library">Learning library</a></p>
      <h1>{t.label}</h1>
      <p className="lead"><MathText text={t.idea} /></p>
      <div className="row">
        <a className="button main" href={`#/practice?topic=${id}`}>Practice this</a>
        <Button icon="board" onClick={() => void newSession({ title: t.label, topic: t.label }).then((s) => go(`/board/${s}`))}>Open a whiteboard</Button>
      </div>
      <section><h2>Rules</h2><dl className="rules">{t.rules.map((r) => <div key={r.name}><dt>{r.name}</dt><dd><MathText text={`$$${r.latex}$$`} /></dd></div>)}</dl></section>
      <section><h2>Worked example</h2>
        {example ? <><p><MathText text={`${example.prompt} $${example.latex}$`} /></p><ol className="numbered">{example.worked.steps.map((s, i) => <li key={i}><MathText text={`${s.note}\n$$${s.latex}$$`} /></li>)}</ol></> : error ? <Notice kind="bad">{error}</Notice> : <p>Working it out…</p>}
      </section>
      <section><h2>Common mistakes</h2><ul>{t.mistakes.map((m) => <li key={m}><MathText text={m} /></li>)}</ul></section>
    </main>
  );
}
