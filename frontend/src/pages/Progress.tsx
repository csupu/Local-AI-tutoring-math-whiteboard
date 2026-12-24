import { useState } from 'react';
import { byTopic, dueNow, perDay, repeated } from '../lib/progress';
import { useList } from '../lib/store';
import { topic } from '../lib/topics';
import type { Activity, Session } from '../lib/types';
import { duration } from '../ui/kit';

export default function Progress() {
  const all = useList<Activity>('activity');
  const sessions = useList<Session>('session');
  if (!all || !sessions) return <main className="loading">Loading…</main>;
  const tries = all.filter((a) => a.type === 'attempt');
  const board = sessions.reduce((n, s) => n + s.seconds, 0);
  const practice = tries.reduce((n, a) => n + (a.seconds ?? 0), 0);
  const topics = byTopic(all).sort((a, b) => a.correct / a.attempts - b.correct / b.attempts);
  const slips = repeated(all);
  const due = dueNow(all);
  if (!tries.length && !board && !slips.length) {
    return (
      <main className="page"><h1>Progress</h1>
        <p className="lead">There is nothing to show yet. This page fills in from problems you answer and time you spend on the whiteboard, and never from estimates.</p>
        <a className="button main" href="#/practice">Start practicing</a></main>
    );
  }
  const right = tries.filter((a) => a.correct).length;
  return (
    <main className="page">
      <h1>Progress</h1>
      <dl className="figures">
        <div><dt>Problems answered</dt><dd>{tries.length}</dd></div>
        <div><dt>Right first time</dt><dd>{right}</dd></div>
        <div><dt>Hints used</dt><dd>{tries.reduce((n, a) => n + (a.hints ?? 0), 0)}</dd></div>
        <div><dt>Time practicing</dt><dd>{duration(practice)}</dd></div>
        <div><dt>Time on the whiteboard</dt><dd>{duration(board)}</dd></div>
      </dl>
      {due.length > 0 && <section><h2>Ready to review</h2><ul className="chips">{due.map((d) => <li key={d.topic}><a className="button plain" href={`#/practice?topic=${d.topic}`}>{topic(d.topic).label}</a></li>)}</ul></section>}
      <Days all={all} />
      {topics.length > 0 && (
        <section>
          <h2>By topic</h2>
          <table className="topics">
            <thead><tr><th>Topic</th><th>Right first time</th><th>Hints</th><th>Hardest solved</th><th>Next review</th></tr></thead>
            <tbody>
              {topics.map((t) => (
                <tr key={t.topic}>
                  <th scope="row"><a href={`#/library/${t.topic}`}>{topic(t.topic).label}</a></th>
                  <td><span className="meter" aria-hidden="true"><span style={{ width: `${(100 * t.correct) / t.attempts}%` }} /></span> {t.correct} of {t.attempts}</td>
                  <td>{t.hints}</td>
                  <td>{['None yet', 'Easier', 'Medium', 'Harder'][t.level]}</td>
                  <td>{t.due <= Date.now() ? 'Now' : new Date(t.due).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section>
        <h2>Repeated mistakes</h2>
        {slips.length ? <ul className="plain-list">{slips.map((m) => <li key={m.id}><span><strong>{m.label}</strong>, {m.count} times</span>{m.topic && <a className="button plain" href={`#/practice?topic=${m.topic}`}>Practice {topic(m.topic).label.toLowerCase()}</a>}</li>)}</ul>
          : <p>No mistake has come up twice yet.</p>}
      </section>
    </main>
  );
}

function Days({ all }: { all: Activity[] }) {
  const [on, setOn] = useState<number | null>(null);
  const days = perDay(all, 14);
  const most = Math.max(1, ...days.map((d) => d.attempts));
  const name = (t: number) => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const shown = on === null ? null : days[on];
  return (
    <section>
      <h2>Problems answered, last 14 days</h2>
      <div className="days" role="group" aria-label="Problems answered each day" onPointerLeave={() => setOn(null)}>
        {days.map((d, i) => (
          <button type="button" key={d.day} aria-label={`${name(d.day)}: ${d.attempts} answered, ${d.correct} right`} className={on === i ? 'on' : ''} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
            <span className="bar" style={{ height: `${(100 * d.attempts) / most}%` }} />
            <span className="day">{new Date(d.day).getDate()}</span>
          </button>
        ))}
      </div>
      <p className="hint" aria-hidden="true">{shown ? `${name(shown.day)}: ${shown.attempts} answered, ${shown.correct} right` : `Most in one day: ${Math.max(...days.map((d) => d.attempts))}`}</p>
    </section>
  );
}
