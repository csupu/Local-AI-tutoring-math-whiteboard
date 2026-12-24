/**
 * The student copies a few lines, then several readers and picture settings are tried on that writing.
 * This chooses settings. It does not train any model.
 */

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { settings, update, useSettings, type EngineRef } from '../lib/settings';
import { put, uid, useList } from '../lib/store';
import type { Point, Sample } from '../lib/types';
import { costsMoney, split } from '../providers';
import { BUILT_IN, engineName, isLocalEngine } from '../recognition/engines';
import { cleanLine, display } from '../recognition/latex';
import { score, type Score } from '../recognition/measure';
import { useModels } from '../ui/EngineSelect';
import { Button, Notice, Range } from '../ui/kit';
import MathText from '../ui/MathText';

const PROMPTS = ['1234567890', 'x+y', '3x+5=20', 'x^{2}+2x+1', '\\frac{3}{4}', '\\sqrt{16}', '\\text{Solve for x}'];

export function InkPad({ value, onChange, width, label }: { value: Point[][]; onChange: (s: Point[][]) => void; width: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const current = useRef<Point[] | null>(null);
  const paint = useCallback(() => {
    const c = ref.current;
    if (!c) return;
    const ratio = window.devicePixelRatio || 1;
    const { width: w, height: h } = c.getBoundingClientRect();
    c.width = w * ratio;
    c.height = h * ratio;
    const ctx = c.getContext('2d')!;
    ctx.scale(ratio, ratio);
    ctx.strokeStyle = getComputedStyle(c).color;
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const s of [...value, ...(current.current ? [current.current] : [])]) {
      ctx.beginPath();
      s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (s.length === 1) ctx.lineTo(s[0][0] + 0.1, s[0][1]);
      ctx.stroke();
    }
  }, [value, width]);
  useEffect(() => {
    paint();
    window.addEventListener('resize', paint);
    return () => window.removeEventListener('resize', paint);
  }, [paint]);
  const at = (e: { clientX: number; clientY: number }): Point => {
    const box = ref.current!.getBoundingClientRect();
    return [Math.round((e.clientX - box.x) * 10) / 10, Math.round((e.clientY - box.y) * 10) / 10];
  };
  return (
    <canvas ref={ref} className="ink-pad" role="img" aria-label={label}
      onPointerDown={(e: PointerEvent<HTMLCanvasElement>) => {
        if (e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        current.current = [at(e)];
        paint();
      }}
      onPointerMove={(e) => {
        if (!current.current) return;
        const moves = e.nativeEvent.getCoalescedEvents?.() ?? [];
        current.current.push(...(moves.length ? moves : [e]).map(at));
        paint();
      }}
      onPointerUp={() => {
        if (current.current) onChange([...value, current.current]);
        current.current = null;
      }}
      onPointerCancel={() => {
        current.current = null;
        paint();
      }} />
  );
}

type Trial = Score & { width: number };

export default function Calibration({ onDone }: { onDone?: () => void }) {
  const s = useSettings();
  const groups = useModels();
  const saved = useList<Sample>('sample');
  const [at, setAt] = useState(0);
  const [ink, setInk] = useState<Point[][][]>(PROMPTS.map(() => []));
  const [labels, setLabels] = useState(PROMPTS);
  const [trials, setTrials] = useState<Trial[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const written = ink.map((_, i) => i).filter((i) => ink[i].length && labels[i].trim());
  const free = groups.flatMap((g) => g.models.filter((m) => m.vision).map((m) => `${g.conn}/${m.id}`)).filter((e) => {
    const { conn, model } = split(e);
    return conn && (e === s.recognition.primary || !costsMoney(conn, model)) && (isLocalEngine(e) || e === s.recognition.primary);
  });
  const available = [BUILT_IN, ...new Set([s.recognition.primary, ...free].filter((e) => e && e !== BUILT_IN))];
  const [picked, setPicked] = useState<EngineRef[]>([BUILT_IN, s.recognition.primary].filter((e, i, all) => e && all.indexOf(e) === i));
  const engines = available.filter((e) => picked.includes(e));
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const measure = async () => {
    setBusy('Starting…');
    const { signal } = (stop.current = new AbortController());
    setError('');
    const before = settings().ink;
    const out: Trial[] = [];
    try {
      const samples = written.map((i) => ({ label: labels[i], strokes: ink[i] }));
      for (const engine of engines) {
        // Line thickness in the picture matters to picture-reading models, so try two.
        for (const width of engine === BUILT_IN ? [before.imageWidth] : [4, 8]) {
          setBusy(`Starting ${engineName(engine)}`);
          update({ ink: { ...before, imageWidth: width } });
          out.push({ width, ...(await score(engine, samples, signal, (n) => setBusy(`${engineName(engine)}, line ${n} of ${samples.length}`))) });
          setTrials([...out]);
        }
      }
      await Promise.all(written.map((i, k) => {
        const id = uid();
        return put('sample', id, {
          id, created: Date.now(), label: labels[i], strokes: ink[i],
          readings: out.map((t) => ({ engine: engineName(t.engine), text: t.reads[k]?.text ?? '', ms: t.reads[k]?.ms ?? 0, error: t.reads[k]?.error })),
        } satisfies Sample);
      }));
    } catch (e) {
      setTrials(null);
      if (!signal.aborted) setError((e as Error).message);
    } finally {
      update({ ink: before });
      setBusy('');
    }
  };

  if (trials && !busy) {
    const best = [...trials].sort((a, b) => b.normalized - a.normalized || a.symbols - b.symbols || a.ms - b.ms)[0];
    const heights = written.map((i) => ink[i].flat().map((p) => p[1])).map((ys) => Math.max(...ys) - Math.min(...ys)).sort((a, b) => a - b);
    const pen = Math.max(2, Math.min(8, Math.round(((heights[heights.length >> 1] ?? 60) / 16) * 2) / 2));
    return (
      <div className="stack">
        <h3>Results from {written.length} {written.length === 1 ? 'line' : 'lines'} of your writing</h3>
        <table>
          <thead><tr><th>Reader</th><th>Picture lines</th><th>Fully right</th><th>Symbols wrong</th><th>Failed</th><th>Average time</th></tr></thead>
          <tbody>{trials.map((t) => (
            <tr key={t.engine + t.width} className={t === best ? 'best' : ''}>
              <td>{engineName(t.engine)}</td><td>{t.engine === BUILT_IN ? 'Fixed' : t.width}</td><td>{t.normalized} of {written.length}</td><td>{Math.round(t.symbols * 100)}%</td><td>{t.failed}</td><td>{(t.ms / 1000).toFixed(2)} s</td>
            </tr>
          ))}</tbody>
        </table>
        <details><summary>What each reader saw</summary>
          <table><thead><tr><th>You wrote</th>{trials.map((t) => <th key={t.engine + t.width}>{engineName(t.engine)}</th>)}</tr></thead>
            <tbody>{written.map((i, k) => <tr key={i}><td><MathText text={display(labels[i])} /></td>{trials.map((t) => <td key={t.engine + t.width}>{t.reads[k] ? (t.reads[k].error ? <em>{t.reads[k].error}</em> : <MathText text={display(t.reads[k].text)} />) : 'Skipped'}</td>)}</tr>)}</tbody></table>
        </details>
        {best.symbols < 1
          ? <Notice kind="good"><strong>Suggested: {engineName(best.engine)}</strong>{best.engine !== BUILT_IN && `, picture lines ${best.width}`}, pen thickness {pen}. It read {best.normalized} of {written.length} lines correctly. That is a small sample, so treat it as a starting point.</Notice>
          : <Notice kind="bad">None of the readers could read these lines. Try writing larger, or type your steps for now.</Notice>}
        <div className="row">
          <Button kind="main" onClick={() => {
            update((x) => ({
              ink: { ...x.ink, width: pen, imageWidth: best.engine === BUILT_IN ? x.ink.imageWidth : best.width },
              recognition: { ...x.recognition, primary: best.engine, backups: [...new Set([...trials.map((t) => t.engine), ...x.recognition.backups])].filter((e) => e !== best.engine) },
            }));
            onDone?.();
          }}>Use these settings</Button>
          <Button onClick={() => (setTrials(null), setInk(PROMPTS.map(() => [])), setAt(0))}>Try again</Button>
          {onDone && <Button kind="quiet" onClick={onDone}>Keep my current settings</Button>}
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <p>Copy each line in your normal writing. MathTutor then compares readers on it and suggests settings. The writing stays in this browser, and nothing is trained on it.</p>
      <div className="calibrate-prompt"><span>Line {at + 1} of {PROMPTS.length}. Write</span> <MathText text={display(PROMPTS[at])} /></div>
      <InkPad key={at} value={ink[at]} width={s.ink.width} label={`Writing area for line ${at + 1}`} onChange={(v) => setInk(ink.map((x, i) => (i === at ? v : x)))} />
      <Range label="Pen thickness" value={s.ink.width} min={1} max={14} step={0.5} onChange={(width) => update({ ink: { ...s.ink, width } })} />
      <label className="field">I wrote something else
        <input value={labels[at]} onChange={(e) => setLabels(labels.map((l, i) => (i === at ? cleanLine(e.target.value) : l)))} />
      </label>
      <div className="row">
        <Button disabled={at === 0 || Boolean(busy)} onClick={() => setAt(at - 1)}>Previous line</Button>
        <Button disabled={!ink[at].length || Boolean(busy)} onClick={() => setInk(ink.map((x, i) => (i === at ? [] : x)))}>Clear</Button>
        {at < PROMPTS.length - 1 && <Button kind={ink[at].length ? 'main' : 'plain'} disabled={Boolean(busy)} onClick={() => setAt(at + 1)}>{ink[at].length ? 'Next line' : 'Skip this line'}</Button>}
        <Button kind={at === PROMPTS.length - 1 ? 'main' : 'plain'} disabled={!written.length || !engines.length || Boolean(busy)} onClick={() => void measure()}>Compare readers</Button>
      </div>
      {available.length > 1 && !busy && (
        <fieldset><legend>Readers to compare</legend>
          <div className="checks">{available.map((e) => <label key={e} className="check"><input type="checkbox" checked={picked.includes(e)} onChange={(ev) => setPicked(ev.target.checked ? [...picked, e] : picked.filter((x) => x !== e))} /> {engineName(e)}</label>)}</div>
          <p className="hint">Each extra model on your computer has to load first, which can take a minute or more for large ones.</p>
        </fieldset>
      )}
      {busy && <Notice>{busy}. A model that isn't loaded yet can take a while to start. <Button onClick={() => stop.current?.abort()}>Stop</Button></Notice>}
      {error && <Notice kind="bad">{error}</Notice>}
      {!busy && available.length === 1 && <p className="hint">Only the built-in reader will be tested. Connect a model that reads images to compare it too.</p>}
      {saved && saved.length > 0 && <p className="hint">{saved.length} earlier samples are saved. You can export or delete them in Settings.</p>}
    </div>
  );
}
