/** Shows exactly what was sent to each reader and what came back, and compares readers side by side. */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSettings } from '../../lib/settings';
import type { Point } from '../../lib/types';
import { costsMoney, split } from '../../providers';
import { boundsOf } from '../../recognition/render';
import { BUILT_IN, engineName, isLocalEngine } from '../../recognition/engines';
import { display, normal } from '../../recognition/latex';
import { attempts, readRows, recall, watchAttempts, type Attempt } from '../../recognition/manager';
import { useModels } from '../../ui/EngineSelect';
import { Button, Dialog, Notice } from '../../ui/kit';
import MathText from '../../ui/MathText';

export function InkView({ rows, label = 'Your handwriting' }: { rows: Point[][][]; label?: string }) {
  const b = boundsOf(rows);
  const pad = 10;
  return (
    <svg className="ink-view" role="img" aria-label={label} viewBox={`${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}`}>
      {rows.flat().map((s, i) => <polyline key={i} points={(s.length === 1 ? [s[0], [s[0][0] + 0.5, s[0][1]]] : s).map((p) => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth={Math.max(b.h / 24, 1.5)} strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
  );
}

interface Compared {
  engine: string;
  text: string;
  ms: number;
  error?: string;
}

export default function Inspector({ onClose }: { onClose: () => void }) {
  const log = useSyncExternalStore(watchAttempts, attempts);
  const [id, setId] = useState<string | null>(null);
  useEffect(() => void recall(), []);
  const shown = log.find((a) => a.id === id) ?? log[0];
  return (
    <Dialog title="How your writing was read" onClose={onClose} wide>
      {!shown ? <p>Nothing has been read since this page was opened. Write a line, then come back.</p> : (
        <div className="inspector">
          <ul className="attempts">
            {log.map((a) => (
              <li key={a.id}>
                <button type="button" className={a === shown ? 'on' : ''} onClick={() => setId(a.id)}>
                  <strong>{a.error ? 'Failed' : a.parsed?.[0] ? <MathText text={display(a.parsed[0])} /> : 'Empty'}</strong>
                  <span>{a.engine}{a.enhanced ? ', heavier strokes' : ''}, {((a.ms ?? 0) / 1000).toFixed(2)} s</span>
                </button>
              </li>
            ))}
          </ul>
          <Detail key={shown.id} a={shown} />
        </div>
      )}
    </Dialog>
  );
}

function Detail({ a }: { a: Attempt }) {
  return (
    <div className="attempt">
      <div className="pictures">
        <figure><figcaption>Your handwriting</figcaption><InkView rows={a.ink} /></figure>
        <figure><figcaption>Picture given to the reader</figcaption>{a.image ? <img src={a.image} alt="The exact picture that was read" /> : <p>No picture was sent.</p>}</figure>
      </div>
      <dl>
        <dt>Reader</dt><dd>{a.engine}</dd>
        <dt>Time</dt><dd>{((a.ms ?? 0) / 1000).toFixed(2)} seconds</dd>
        <dt>Request</dt><dd>{a.request}, {a.lines === 1 ? 'one line' : `${a.lines} lines`}{a.enhanced ? ', second try with heavier strokes' : ''}</dd>
        {a.error && <><dt>Problem</dt><dd>{a.error}{a.kind ? ` (${a.kind.replace('_', ' ')})` : ''}</dd></>}
        <dt>Exact reply</dt><dd><pre>{a.raw || '(empty)'}</pre></dd>
        <dt>Text used</dt><dd>{a.parsed?.length ? a.parsed.map((t, i) => <div key={i}><MathText text={display(t)} /> <code>{t}</code></div>) : 'None'}</dd>
      </dl>
      <Compare a={a} />
    </div>
  );
}

function Compare({ a }: { a: Attempt }) {
  const { recognition, localOnly } = useSettings();
  const groups = useModels();
  const [chosen, setChosen] = useState<string[]>([BUILT_IN, ...[recognition.primary].filter((e) => e && e !== BUILT_IN)]);
  const [results, setResults] = useState<Compared[]>([]);
  const [busy, setBusy] = useState(false);
  const options = [BUILT_IN, ...groups.flatMap((g) => g.models.filter((m) => m.vision).map((m) => `${g.conn}/${m.id}`))].filter((e) => !localOnly || isLocalEngine(e));
  const run = async () => {
    setBusy(true);
    setResults([]);
    for (const engine of chosen) {
      const started = performance.now();
      const out = await readRows(a.ink, new AbortController().signal, engine).catch((e: Error) => [{ text: '', error: e.message }]);
      const error = out.find((o) => o.error)?.error;
      setResults((r) => [...r, { engine, text: out.map((o) => o.text).join(' \\quad '), ms: performance.now() - started, error }]);
    }
    setBusy(false);
  };
  const agree = new Map<string, number>();
  results.forEach((r) => !r.error && agree.set(normal(r.text), (agree.get(normal(r.text)) ?? 0) + 1));
  return (
    <section className="compare">
      <h3>Compare readers on this writing</h3>
      <div className="checks">
        {options.map((e) => {
          const { conn, model } = split(e);
          return (
            <label key={e} className="check">
              <input type="checkbox" checked={chosen.includes(e)} onChange={(ev) => setChosen(ev.target.checked ? [...chosen, e] : chosen.filter((x) => x !== e))} />
              {engineName(e)}{conn && costsMoney(conn, model) ? ' (paid)' : ''}
            </label>
          );
        })}
      </div>
      <Button kind="main" disabled={busy || !chosen.length} onClick={() => void run()}>{busy ? 'Reading…' : 'Compare'}</Button>
      {results.length > 0 && (
        <table>
          <thead><tr><th>Reader</th><th>Result</th><th>Time</th></tr></thead>
          <tbody>{results.map((r) => <tr key={r.engine}><td>{engineName(r.engine)}</td><td>{r.error ?? <MathText text={display(r.text)} />}</td><td>{(r.ms / 1000).toFixed(2)} s</td></tr>)}</tbody>
        </table>
      )}
      {!busy && results.length > 1 && <Notice>{agree.size <= 1 ? 'All readers that answered agree.' : 'The readers disagree. Correct the line on the board if the wrong one was used.'}</Notice>}
    </section>
  );
}
