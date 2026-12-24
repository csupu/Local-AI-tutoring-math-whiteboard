import { useRef, useState } from 'react';
import { importFile } from '../lib/data';
import { startDemo } from '../lib/demo';
import { update } from '../lib/settings';
import { Button, Notice, StatusMark } from '../ui/kit';
import MathText from '../ui/MathText';
import { go } from '../ui/router';

const WORK: [string, 'given' | 'verified' | 'incorrect', string][] = [
  ['3(x + 2) = 21', 'given', ''],
  ['3x + 2 = 21', 'incorrect', 'The number outside the parentheses has to multiply every term inside.'],
  ['3x + 6 = 21', 'verified', ''],
  ['x = 5', 'verified', ''],
];

export default function Landing({ returning }: { returning: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  return (
    <main className="landing">
      <div className="landing-copy">
        <h1>A math whiteboard that marks your working</h1>
        <p>Write by hand. MathTutor reads each line, checks it with exact algebra, and helps you find the step that went wrong.</p>
        <div className="row">
          <Button kind="main" onClick={() => (update({ setup: { step: 0, done: false } }), go('/setup'))}>Get started</Button>
          <Button onClick={() => void startDemo().then((id) => go(`/board/${id}`))}>Try the demo</Button>
        </div>
        <p className="landing-more">
          {returning && <a href="#/home">Continue with your existing setup</a>}
          <button type="button" className="linklike" onClick={() => file.current?.click()}>Import a MathTutor file</button>
        </p>
        <input ref={file} type="file" accept=".json" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void f.text().then((t) => importFile(t, { withSettings: true })).then(() => go('/home'), (x: Error) => setError(x.message));
        }} />
        {error && <Notice kind="bad">{error}</Notice>}
        <p className="hint">Free, with no account needed. The checker works without any AI. Your work is saved on this device.</p>
      </div>
      <div className="landing-sheet" role="img" aria-label="Example: a student solves 3(x + 2) = 21. The second line is marked wrong with a reason, and the corrected lines are ticked.">
        {WORK.map(([latex, status, why], i) => (
          <div key={latex} className={`landing-line ${status}`} style={{ animationDelay: `${0.25 + i * 0.45}s` }} aria-hidden="true">
            {status !== 'given' ? <StatusMark status={status} size={22} /> : <span className="mark" />}
            <span><MathText text={`$${latex}$`} />{why && <small>{why}</small>}</span>
          </div>
        ))}
      </div>
    </main>
  );
}
