/** First-run setup. Every step can be skipped, and progress is kept if the page is closed. */

import { useEffect, useState } from 'react';
import { edition, gb, system, type SystemReport } from '../lib/edition';
import { adopt, recommend, testConnection, type Advice, type Profile } from '../lib/setup';
import { settings, update, useSettings, type Settings } from '../lib/settings';
import { split } from '../providers';
import { BUILT_IN, engineName } from '../recognition/engines';
import { EngineSelect } from '../ui/EngineSelect';
import { Button, Choices, Notice, Toggle } from '../ui/kit';
import { go } from '../ui/router';
import Calibration from './Calibration';
import { LearningForm } from './Settings';
import { ProviderList } from './Providers';
import Tutorial from './Tutorial';

const STEPS = ['Where you learn', 'About you', 'This device', 'AI providers', 'Reading and tutoring', 'Your handwriting', 'Try it out'];

export default function Setup() {
  const s = useSettings();
  const step = Math.min(s.setup.step, STEPS.length - 1);
  const to = (n: number) => {
    if (n >= STEPS.length) {
      update({ setup: { step: 0, done: true } });
      go('/home');
    } else update({ setup: { ...s.setup, step: Math.max(0, n) } });
    window.scrollTo(0, 0);
  };
  return (
    <main className="page setup">
      <div className="setup-head">
        <p>Step {step + 1} of {STEPS.length}</p>
        <progress value={step + 1} max={STEPS.length} aria-label="Setup progress" />
        <Button kind="quiet" onClick={() => (update({ setup: { step, done: true } }), go('/home'))}>Skip the rest</Button>
      </div>
      <h1>{STEPS[step]}</h1>
      {[<Environment key="where" />, <LearningForm key="about" />, <Device key="device" />, <ProviderList key="ai" />, <Engines key="engines" />, <Calibration key="ink" onDone={() => to(step + 1)} />, <Tutorial key="try" />][step]}
      <div className="setup-foot">
        <Button onClick={() => (step ? to(step - 1) : go('/'))}>Back</Button>
        <Button kind="main" onClick={() => to(step + 1)}>{step === STEPS.length - 1 ? 'Finish' : step === 5 ? 'Continue' : 'Next'}</Button>
      </div>
    </main>
  );
}

const WHERE: { value: Settings['environment']; title: string; rows: [string, string][] }[] = [
  { value: 'website', title: 'In this browser, with online AI', rows: [['Privacy', 'Your work is saved on this device. What you ask is sent to the provider you choose.'], ['Internet', 'Needed for AI help'], ['Hardware', 'Any computer, tablet or phone'], ['Cost', 'Free allowances exist. Some providers charge.'], ['Good for', 'Starting quickly']] },
  { value: 'local', title: 'All on my computer', rows: [['Privacy', 'Nothing leaves your computer'], ['Internet', 'Only to download models'], ['Hardware', 'Best with a graphics card with 8 GB of memory or more'], ['Cost', 'Free'], ['Good for', 'Privacy and working offline']] },
  { value: 'hybrid', title: 'My computer first, online as a backup', rows: [['Privacy', 'Work leaves your computer only when the local model fails and you allowed a backup'], ['Internet', 'Sometimes'], ['Hardware', 'As above'], ['Cost', 'Free unless you allow paid backups'], ['Good for', 'The most dependable results']] },
  { value: 'none', title: 'No AI', rows: [['Privacy', 'Nothing leaves this device'], ['Internet', 'Not needed after the first visit'], ['Hardware', 'Anything'], ['Cost', 'Free'], ['Good for', 'Checked steps, hints and practice, plus the built-in handwriting reader']] },
];

function Environment() {
  const { environment } = useSettings();
  return (
    <>
      <p className="lead">You can change this later without losing anything.</p>
      <Choices label="Where should the AI run?" value={environment} onChange={(v) => update({ environment: v, localOnly: v === 'local' || v === 'none' })}
        options={WHERE.map((w) => ({ value: w.value, title: w.title, body: <span className="facts">{w.rows.map(([k, v]) => <span key={k}><b>{k}</b> {v}</span>)}</span> }))} />
      {environment === 'local' && edition() !== 'local' && <Notice>Local AI works best in the downloaded MathTutor app, which connects to Ollama for you. <a href="#/help/local">How to get it</a></Notice>}
    </>
  );
}

function Device() {
  const local = edition() === 'local';
  const [report, setReport] = useState<SystemReport | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const look = () => system().then(setReport, (e: Error) => setError(e.message));
  useEffect(() => void (local && look()), [local]);
  const memory = report?.gpus[0]?.memory;
  return (
    <>
      {!local && (
        <Notice>A website can't see your graphics card, memory or installed programs, so MathTutor won't guess. This browser reports {navigator.hardwareConcurrency || 'an unknown number of'} processor threads, which is plenty for the built-in reader. The downloaded app checks the rest for you.</Notice>
      )}
      {error && <Notice kind="bad">{error}</Notice>}
      {local && !report && !error && <p>Looking at this computer…</p>}
      {report && (
        <dl className="setup">
          <div><dt>System</dt><dd>{report.os}</dd></div>
          <div><dt>Processor</dt><dd>{report.cpu}, {report.threads} threads</dd></div>
          <div><dt>Memory</dt><dd>{gb(report.memory)}</dd></div>
          <div><dt>Graphics card</dt><dd>{report.gpus.length ? report.gpus.map((g) => `${g.name}, ${gb(g.memory)}`).join('; ') : 'No NVIDIA card found. Other cards may still work with Ollama.'}</dd></div>
          <div><dt>Free disk space</dt><dd>{gb(report.disk_free)}</dd></div>
          <div><dt>Ollama</dt><dd>{report.ollama.running ? `Running, version ${report.ollama.version}` : report.ollama.installed ? 'Installed, not running' : 'Not installed'}
            {report.ollama.installed && !report.ollama.running && <Button disabled={starting} onClick={() => {
              setStarting(true);
              void fetch('/api/ollama-start', { method: 'POST' }).then(look).finally(() => setStarting(false));
            }}>{starting ? 'Starting…' : 'Start it'}</Button>}
            {!report.ollama.installed && <> <a href="https://ollama.com/download" target="_blank" rel="noreferrer noopener">Get Ollama</a> (about 1 GB, free)</>}</dd></div>
        </dl>
      )}
      <ProfilePicker memory={memory} ollama={Boolean(report?.ollama.running)} />
    </>
  );
}

function ProfilePicker({ memory, ollama }: { memory?: number; ollama: boolean }) {
  const [profile, setProfile] = useState<Profile>('balanced');
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (p: Profile) => {
    setProfile(p);
    setAdvice(null);
    if (p === 'custom') return;
    setBusy(true);
    // Ollama that is already running needs no setup, so connect it now.
    if (ollama && !settings().connections.some((c) => c.kind === 'ollama')) await testConnection({ id: 'ollama', kind: 'ollama' });
    if (p === 'private') update({ localOnly: true });
    const a = await recommend(p, memory);
    adopt(a);
    setAdvice(a);
    setBusy(false);
  };
  // Someone who chose their own computer and already has Ollama shouldn't have to find another button.
  useEffect(() => {
    const { environment, connections } = settings();
    if (ollama && !connections.length && (environment === 'local' || environment === 'hybrid')) void run('balanced');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once, when Ollama is found
  }, [ollama]);
  return (
    <>
      <Choices label="Choose a starting point" value={profile} onChange={(p) => void run(p)} options={[
        { value: 'light', title: 'Lightweight', body: 'The built-in reader only. 8 MB download, no graphics card.' },
        { value: 'balanced', title: 'Balanced', body: 'The best free model you have connected, checked by the built-in reader.' },
        { value: 'accurate', title: 'High accuracy', body: 'Like Balanced, with your strongest free model for tutoring even if switching takes longer.' },
        { value: 'private', title: 'Maximum privacy', body: 'Only things that run on this computer.' },
        { value: 'custom', title: 'I will choose', body: 'Leaves your current choices alone.' },
      ]} />
      {!advice && profile !== 'custom' && <Button disabled={busy} onClick={() => void run(profile)}>{busy ? 'Checking…' : `Use ${profile === 'balanced' ? 'Balanced' : 'this'}`}</Button>}
      {advice && <Notice kind="good"><strong>Reads with {engineName(advice.primary)}, tutors with {advice.tutor ? engineName(advice.tutor) : "MathTutor's checker"}.</strong><ul>{advice.why.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
      <p className="hint">Nothing large is downloaded without asking you first.</p>
    </>
  );
}

function Engines() {
  const s = useSettings();
  const [why, setWhy] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    setBusy(true);
    const a = await recommend('balanced', edition() === 'local' ? (await system().catch(() => null))?.gpus[0]?.memory : undefined);
    adopt(a);
    setWhy(a.why);
    setBusy(false);
  };
  useEffect(() => {
    if (settings().recognition.primary === BUILT_IN && settings().connections.length) void pick();
  }, []);
  return (
    <>
      <div className="row"><Button onClick={() => void pick()} disabled={busy}>{busy ? 'Choosing…' : 'Choose for me'}</Button></div>
      {why.length > 0 && <Notice kind="good"><ul>{why.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
      <EngineSelect label="Reads my handwriting" use="handwriting" value={s.recognition.primary} none="Nothing, I will type my steps" onChange={(primary) => update({ recognition: { ...s.recognition, primary, backups: s.recognition.backups.filter((b) => b !== primary) } })} />
      <EngineSelect label="Backup if that fails" use="handwriting" value={s.recognition.backups[0] ?? ''} none="No backup" onChange={(b) => update({ recognition: { ...s.recognition, backups: b ? [b, ...s.recognition.backups.slice(1).filter((x) => x !== b)] : [] } })} />
      <Toggle label="Check readings with the built-in reader" hint="It specializes in formulas. When both agree, the text is more trustworthy." value={s.recognition.crossCheck} onChange={(crossCheck) => update({ recognition: { ...s.recognition, crossCheck } })} />
      <EngineSelect label="Tutors me" use="tutoring" value={s.tutor} none="MathTutor's checker, no AI" onChange={(tutor) => update({ tutor })} />
      <EngineSelect label="Stronger model for hard questions" hint="Used only when you press Ask the stronger model." use="tutoring" value={s.reasoner} none="Same as my tutor" onChange={(reasoner) => update({ reasoner })} />
      <p className="hint">The built-in reader handles formulas. Sentences need a model that reads images{s.recognition.primary !== BUILT_IN && split(s.recognition.primary).conn ? `, such as the one you chose` : ''}.</p>
    </>
  );
}

