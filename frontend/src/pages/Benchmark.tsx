/** Scores readers on saved writing or on a samples file, on this device. */

import { useEffect, useRef, useState } from 'react';
import { download } from '../board/export';
import { settings, type EngineRef } from '../lib/settings';
import { list } from '../lib/store';
import type { Sample } from '../lib/types';
import { costsMoney, split } from '../providers';
import { BUILT_IN, engineName } from '../recognition/engines';
import { AS_SET_UP, parseSamples, score, summarize, type Known, type Score } from '../recognition/measure';
import { useModels } from '../ui/EngineSelect';
import { Button, Notice } from '../ui/kit';

const nameIt = (e: EngineRef) => (e === AS_SET_UP ? 'As set up, with backups' : engineName(e));
const percent = (n: number, of: number) => `${Math.round((100 * n) / Math.max(1, of))}%`;

export default function Benchmark() {
  const groups = useModels();
  const file = useRef<HTMLInputElement>(null);
  const [samples, setSamples] = useState<Known[]>([]);
  const [from, setFrom] = useState('');
  const [picked, setPicked] = useState<EngineRef[]>([BUILT_IN]);
  const [scores, setScores] = useState<Score[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const stop = useRef<AbortController | null>(null);
  useEffect(() => {
    void list<Sample>('sample').then((all) => all.length && (setSamples(all), setFrom('your saved writing')));
    return () => stop.current?.abort();
  }, []);
  const options = [AS_SET_UP, BUILT_IN, ...groups.flatMap((g) => g.models.filter((m) => m.vision).map((m) => `${g.conn}/${m.id}`))];

  const run = async () => {
    const { signal } = (stop.current = new AbortController());
    setScores([]);
    setError('');
    const done: Score[] = [];
    try {
      for (const engine of options.filter((e) => picked.includes(e))) {
        done.push(await score(engine, samples, signal, (n) => setBusy(`${nameIt(engine)}, ${n} of ${samples.length}`)));
        setScores([...done]);
      }
    } catch (e) {
      if (!signal.aborted) setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const kinds = [...new Set(samples.map((s) => s.kind).filter((k) => k !== undefined))];

  return (
    <div className="stack benchmark">
      <p>This scores readers on writing whose correct text is known. Everything stays on this device, except lines sent to a cloud model you tick below.</p>
      <div className="row">
        <Button onClick={() => file.current?.click()}>Open a samples file</Button>
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Samples file" onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void f.text().then((t) => (setSamples(parseSamples(t)), setFrom(f.name), setScores([]), setError(''))).catch((x: Error) => setError(x.message));
        }} />
        <p>{samples.length ? `${samples.length} lines from ${from}.` : 'No writing yet. Test your handwriting in Settings first, or open a samples file.'}</p>
      </div>
      <fieldset><legend>Readers to score</legend>
        <div className="checks">{options.map((e) => {
          const { conn, model } = split(e);
          return <label key={e} className="check"><input type="checkbox" checked={picked.includes(e)} onChange={(ev) => setPicked(ev.target.checked ? [...picked, e] : picked.filter((x) => x !== e))} /> {nameIt(e)}{conn && costsMoney(conn, model) ? ' (paid)' : ''}</label>;
        })}</div>
      </fieldset>
      <div className="row">
        <Button kind="main" disabled={!samples.length || !picked.length || Boolean(busy)} onClick={() => void run()}>Score the readers</Button>
        {busy && <Button onClick={() => stop.current?.abort()}>Stop</Button>}
        {!busy && scores.length > 0 && <Button onClick={() => download('mathtutor-benchmark.json', JSON.stringify({ app: 'mathtutor-benchmark', version: __APP_VERSION__, at: new Date().toISOString(), from, ink: settings().ink, labels: samples.map((s) => s.label), scores }))}>Save the results</Button>}
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <Notice kind="bad">{error}</Notice>}
      {scores.length > 0 && (
        <div className="scroll-x"><table>
          <thead><tr><th>Reader</th><th>Same characters</th><th>Same mathematics</th><th>Symbols wrong</th><th>Failed</th><th>Used a backup</th><th>Typical time</th></tr></thead>
          <tbody>{scores.map((t) => (
            <tr key={t.engine}><td>{nameIt(t.engine)}</td><td>{percent(t.exact, t.samples)}</td><td>{percent(t.normalized, t.samples)}</td><td>{Math.round(t.symbols * 100)}%</td><td>{percent(t.failed, t.samples)}</td><td>{t.engine === AS_SET_UP ? percent(t.fallbacks, t.samples) : 'Does not apply'}</td><td>{(t.ms / 1000).toFixed(2)} s</td></tr>
          ))}</tbody>
        </table></div>
      )}
      {scores.length > 0 && kinds.length > 1 && (
        <div className="scroll-x"><table>
          <thead><tr><th>Same mathematics, by kind</th>{scores.map((t) => <th key={t.engine}>{nameIt(t.engine)}</th>)}</tr></thead>
          <tbody>{kinds.map((k) => {
            const at = samples.flatMap((s, i) => (s.kind === k ? [i] : []));
            return <tr key={k}><td>{k}</td>{scores.map((t) => <td key={t.engine}>{summarize(t.engine, at.map((i) => samples[i]), at.map((i) => t.reads[i])).normalized} of {at.length}</td>)}</tr>;
          })}</tbody>
        </table></div>
      )}
    </div>
  );
}
