import { useEffect, useState } from 'react';
import { dueNow, perDay, repeated } from '../lib/progress';
import { useSettings } from '../lib/settings';
import { getMeta, useList } from '../lib/store';
import { TOPIC_IDS, topic } from '../lib/topics';
import type { Activity, Session } from '../lib/types';
import { split } from '../providers';
import { BUILT_IN, engineName } from '../recognition/engines';
import { ago, Button } from '../ui/kit';
import { SessionName, startBlank } from './Sessions';

export default function Home() {
  const s = useSettings();
  const sessions = useList<Session>('session');
  const all = useList<Activity>('activity');
  const [last, setLast] = useState<string>();
  useEffect(() => void getMeta<string>('last-session').then(setLast), []);
  if (!sessions || !all) return <main className="loading">Loading…</main>;
  const recent = sessions.filter((x) => !x.archived).sort((a, b) => b.updated - a.updated);
  const resume = recent.find((x) => x.id === last) ?? recent[0];
  const due = dueNow(all);
  const slip = repeated(all, Date.now() - 30 * 86_400_000).find((m) => m.topic);
  const seen = new Set(all.map((a) => a.topic));
  const fresh = TOPIC_IDS.filter((t) => topic(t).course === s.level && !seen.has(t));
  const today = perDay(all, 1)[0];
  const next = due[0] ? { t: due[0].topic, why: 'It is time to review this.' } : slip ? { t: slip.topic!, why: `${slip.label} came up ${slip.count} times this month.` } : fresh[0] ? { t: fresh[0], why: `Part of ${s.level} that you haven't practiced yet.` } : null;
  const reader = s.recognition.primary;
  return (
    <main className="page home">
      <h1>{resume ? 'Pick up where you left off' : 'Ready when you are'}</h1>
      <div className="desk">
        {resume ? (
          <a className="sheet resume" href={`#/board/${resume.id}`}>
            <strong><SessionName s={resume} /></strong><span>{ago(resume.updated)}</span>
            {resume.lines.length > 0 && <span className="sheet-lines">{resume.lines.length} {resume.lines.length === 1 ? 'step' : 'steps'}{resume.lines.some((l) => l.status === 'incorrect') ? ', with something to fix' : ''}</span>}
          </a>
        ) : <button type="button" className="sheet resume" onClick={() => void startBlank()}><strong>Start your first whiteboard</strong><span>Write a problem and work it out line by line.</span></button>}
        <div className="desk-side">
          <Button kind="main" icon="plus" onClick={() => void startBlank()}>New whiteboard</Button>
          {next && <a className="next" href={`#/practice?topic=${next.t}`}><strong>Practice {topic(next.t).label.toLowerCase()}</strong><span>{next.why}</span></a>}
          {today.attempts > 0 && <p>Today: {today.correct} of {today.attempts} right first time.</p>}
        </div>
      </div>
      {recent.length > 1 && <section><h2>Recent sessions</h2><ul className="sessions">{recent.filter((x) => x !== resume).slice(0, 5).map((x) => <li key={x.id}><a href={`#/board/${x.id}`}><strong><SessionName s={x} /></strong><span>{ago(x.updated)}</span></a></li>)}</ul></section>}
      <section>
        <h2>Your setup</h2>
        <dl className="setup">
          <div><dt>Handwriting</dt><dd>{reader === BUILT_IN ? 'Built-in reader' : reader ? engineName(reader) : 'Not chosen. You can type your steps.'} <a href="#/settings/handwriting">Change</a></dd></div>
          <div><dt>Tutor</dt><dd>{split(s.tutor).conn ? engineName(s.tutor) : "MathTutor's checker"} <a href="#/providers">Change</a></dd></div>
          <div><dt>Level</dt><dd>{s.level} <a href="#/settings/learning">Change</a></dd></div>
        </dl>
        {!s.setup.done && <p><a className="button plain" href="#/setup">Finish setting up</a></p>}
      </section>
    </main>
  );
}
