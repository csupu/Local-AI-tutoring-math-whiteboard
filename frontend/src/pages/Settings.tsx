import { useEffect, useRef, useState, type ReactNode } from 'react';
import { download } from '../board/export';
import { exportAll, importFile } from '../lib/data';
import { api, edition, system, type SystemReport } from '../lib/edition';
import { DEFAULTS, LEVELS, setSecret, update, useSettings, type EngineRef, type Settings as Prefs } from '../lib/settings';
import { getMeta, list, remove, setMeta, useList, wipe } from '../lib/store';
import { syncNow, syncState, useSync } from '../lib/sync';
import type { Sample } from '../lib/types';
import { engineName } from '../recognition/engines';
import { MODES, OBSERVE } from '../tutor/modes';
import { EngineSelect } from '../ui/EngineSelect';
import { ago, Button, Confirm, Field, Notice, Range, Select, Toggle } from '../ui/kit';
import { go } from '../ui/router';
import { forget } from '../recognition/manager';
import Calibration from './Calibration';

const TABS: Record<string, { label: string; body: () => ReactNode; only?: 'local' | 'hosted' }> = {
  learning: { label: 'Learning', body: () => <LearningForm /> },
  tutor: { label: 'Tutor and marking', body: () => <TutorForm /> },
  handwriting: { label: 'Handwriting', body: () => <HandwritingForm /> },
  look: { label: 'Appearance', body: () => <LookForm /> },
  data: { label: 'Data and privacy', body: () => <DataForm /> },
  account: { label: 'Account', body: () => <Account />, only: 'hosted' },
  computer: { label: 'This computer', body: () => <Computer />, only: 'local' },
};

export default function Settings({ tab = 'learning' }: { tab?: string }) {
  const tabs = Object.entries(TABS).filter(([, t]) => !t.only || t.only === edition());
  const current = tabs.find(([id]) => id === tab) ?? tabs[0];
  return (
    <main className="page">
      <h1>Settings</h1>
      <nav className="subnav" aria-label="Settings">{tabs.map(([id, t]) => <a key={id} href={`#/settings/${id}`} aria-current={id === current[0] ? 'page' : undefined}>{t.label}</a>)}</nav>
      <div className="stack settings">{current[1].body()}</div>
    </main>
  );
}

const COURSES = LEVELS.filter((l) => l !== 'Something else');

export function LearningForm() {
  const s = useSettings();
  const own = !COURSES.includes(s.level);
  return (
    <>
      <Select label="What are you studying?" value={own ? 'Something else' : s.level} options={LEVELS.map((l) => [l, l] as const)} onChange={(level) => update({ level })} />
      {own && <Field label="Describe your course">{(id) => <input id={id} value={s.level === 'Something else' ? '' : s.level} placeholder="For example, IB Mathematics AA" onChange={(e) => update({ level: e.target.value || 'Something else' })} />}</Field>}
      <Field label="Topics or units you are on now" hint="Separate them with commas.">{(id) => <input id={id} defaultValue={s.courses.join(', ')} onBlur={(e) => update({ courses: e.target.value.split(',').map((c) => c.trim()).filter(Boolean) })} />}</Field>
      <Field label="What do you want to get better at?">{(id) => <textarea id={id} rows={2} value={s.goals} onChange={(e) => update({ goals: e.target.value })} />}</Field>
      <Select label="How much should explanations say?" value={s.detail} options={[['short', 'Short'], ['normal', 'Normal'], ['thorough', 'Thorough']]} onChange={(detail) => update({ detail })} />
      <Select label="Style of explanation" value={s.style} options={[['plain', 'Everyday words'], ['visual', 'Pictures and examples'], ['formal', 'Precise mathematical language']]} onChange={(style) => update({ style })} />
      <Select label="Starting difficulty for practice" value={s.difficulty} options={[[1, 'Easier'], [2, 'Medium'], [3, 'Harder']] as const} onChange={(difficulty) => update({ difficulty: difficulty })} />
      <Toggle label="Give hints before answers" value={s.hintsFirst} onChange={(hintsFirst) => update({ hintsFirst })} />
      <Toggle label="Show final answers without asking me" hint="When this is off, a reply that gives the answer away stays hidden until you choose to see it." value={s.revealAnswers} onChange={(revealAnswers) => update({ revealAnswers })} />
    </>
  );
}

function TutorForm() {
  const s = useSettings();
  const o = s.observe;
  const set = (p: Partial<typeof o>) => update({ observe: { ...o, ...p } });
  return (
    <>
      <Select label="Help style" hint={MODES[s.tutorMode].about} value={s.tutorMode} options={Object.entries(MODES).map(([k, m]) => [k as Prefs['tutorMode'], m.label] as const)} onChange={(tutorMode) => update({ tutorMode })} />
      <EngineSelect label="Tutor" use="tutoring" value={s.tutor} none="MathTutor's checker, no AI" onChange={(tutor) => update({ tutor })} />
      <EngineSelect label="Stronger model" hint="Used only when you press Ask the stronger model." use="tutoring" value={s.reasoner} none="None" onChange={(reasoner) => update({ reasoner })} />
      <h2>While I work</h2>
      <Toggle label="Read my writing as I go" value={o.on} onChange={(on) => set({ on })} />
      <Select label="What to do" hint={OBSERVE[o.mode].about} value={o.mode} options={Object.entries(OBSERVE).map(([k, m]) => [k as typeof o.mode, m.label] as const)} onChange={(mode) => set({ mode })} />
      <Range label="Wait after I stop writing" value={o.delay / 1000} min={0.5} max={6} step={0.5} unit=" s" onChange={(v) => set({ delay: v * 1000 })} />
      <Range label="Speak up at most every" value={o.pause} min={20} max={600} step={10} unit=" s" onChange={(pause) => set({ pause })} />
    </>
  );
}

function HandwritingForm() {
  const s = useSettings();
  const r = s.recognition;
  const set = (p: Partial<typeof r>) => update({ recognition: { ...r, ...p } });
  const [adding, setAdding] = useState<EngineRef>('');
  const [calibrating, setCalibrating] = useState(false);
  const samples = useList<Sample>('sample');
  const [clearing, setClearing] = useState(false);
  const move = (i: number, by: number) => {
    const next = [...r.backups];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    set({ backups: next });
  };
  return (
    <>
      <EngineSelect label="Reads my handwriting" use="handwriting" value={r.primary} none="Nothing, I type my steps" onChange={(primary) => set({ primary, backups: r.backups.filter((b) => b !== primary) })} />
      <fieldset className="backups">
        <legend>If that fails, try these in order</legend>
        <ol>{r.backups.map((b, i) => (
          <li key={b}><span>{engineName(b)}</span>
            <Button kind="quiet" disabled={i === 0} aria-label={`Move ${engineName(b)} up`} icon="up" onClick={() => move(i, -1)} />
            <Button kind="quiet" disabled={i === r.backups.length - 1} aria-label={`Move ${engineName(b)} down`} icon="down" onClick={() => move(i, 1)} />
            <Button kind="quiet" aria-label={`Remove ${engineName(b)}`} icon="close" onClick={() => set({ backups: r.backups.filter((x) => x !== b) })} /></li>
        ))}</ol>
        <div className="row"><EngineSelect bare label="Add a backup" use="handwriting" value={adding} none="Choose a backup" onChange={setAdding} />
          <Button disabled={!adding || adding === r.primary || r.backups.includes(adding)} onClick={() => (set({ backups: [...r.backups, adding] }), setAdding(''))}>Add</Button></div>
        <p className="hint">After the last one, MathTutor asks you to type the line. Backups that cost money are skipped unless you allow them under AI providers.</p>
      </fieldset>
      <Toggle label="Check readings with the built-in reader" hint="Free and on this device. When two readers disagree you see both." value={r.crossCheck} onChange={(crossCheck) => set({ crossCheck })} />
      <Toggle label="Try again with heavier strokes" hint="One more attempt with a clearer picture before moving to a backup." value={r.enhance} onChange={(enhance) => set({ enhance })} />
      <Toggle label="Remember how my writing was read" hint="Keeps the last 40 readings, with their pictures, in this browser so you can look at them later." value={r.history} onChange={(history) => (set({ history }), history || void forget())} />
      <Toggle label="Smooth shaky strokes" value={s.ink.smoothing} onChange={(smoothing) => update({ ink: { ...s.ink, smoothing } })} />
      <Range label="Line thickness in the picture sent to models" value={s.ink.imageWidth} min={2} max={14} onChange={(imageWidth) => update({ ink: { ...s.ink, imageWidth } })} />
      <Range label="Pen thickness for new whiteboards" value={s.ink.width} min={1} max={14} step={0.5} onChange={(width) => update({ ink: { ...s.ink, width } })} />
      <h2>Test it on your writing</h2>
      {calibrating ? <Calibration onDone={() => setCalibrating(false)} /> : <Button onClick={() => setCalibrating(true)}>Compare readers on my writing</Button>}
      {samples && samples.length > 0 && (
        <div className="row"><p>{samples.length} writing samples are saved in this browser.</p>
          <Button onClick={() => void list<Sample>('sample').then((all) => download('mathtutor-samples.json', JSON.stringify({ app: 'mathtutor-samples', samples: all })))}>Export samples</Button>
          <Button onClick={() => setClearing(true)}>Delete samples</Button></div>
      )}
      {clearing && <Confirm title="Delete your writing samples?" body="Your whiteboards are not affected." action="Delete" onYes={() => samples?.forEach((x) => void remove('sample', x.id))} onClose={() => setClearing(false)} />}
    </>
  );
}

function LookForm() {
  const s = useSettings();
  return (
    <>
      <Select label="Theme" value={s.theme} options={[['system', 'Same as my device'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(theme) => update({ theme })} />
      <Select label="Paper" value={s.paper.kind} options={[['graph', 'Graph'], ['lined', 'Lined'], ['blank', 'Blank']]} onChange={(kind) => update({ paper: { ...s.paper, kind } })} />
      <Select label="Paper color" value={s.paper.tint} options={[['plain', 'Plain'], ['blue', 'Blue'], ['green', 'Green'], ['yellow', 'Yellow'], ['grey', 'Gray']]} onChange={(tint) => update({ paper: { ...s.paper, tint } })} />
    </>
  );
}

function DataForm() {
  const s = useSettings();
  const file = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [wiping, setWiping] = useState(false);
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => void navigator.storage?.persisted?.().then(setKept), []);
  return (
    <>
      <p>Your whiteboards, steps, conversations and practice history are saved {edition() === 'local' ? 'in this browser and in MathTutor’s database on this computer' : 'in this browser'}. Keys for AI services are kept separately and are never part of an export.</p>
      {kept === false && <Notice kind="warn">Your browser may clear saved work if the device runs out of space. <Button onClick={() => void navigator.storage.persist().then(setKept)}>Ask it to keep my work</Button></Notice>}
      <Toggle label="Keep everything on this computer" hint="Blocks every cloud provider." value={s.localOnly} onChange={(localOnly) => update({ localOnly })} />
      <div className="row">
        <Button icon="download" onClick={() => void exportAll().then((t) => download(`mathtutor-${new Date().toISOString().slice(0, 10)}.json`, t))}>Export everything</Button>
        <Button onClick={() => file.current?.click()}>Import a file</Button>
      </div>
      <input ref={file} type="file" accept=".json" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void f.text().then((t) => importFile(t)).then((r) => setSaid({ ok: true, text: `Added ${r.sessions} sessions and their history. Nothing was replaced.` }), (x: Error) => setSaid({ ok: false, text: x.message }));
      }} />
      {said && <Notice kind={said.ok ? 'good' : 'bad'}>{said.text}</Notice>}
      <h2>Start over</h2>
      <div className="row"><Button onClick={() => (update({ setup: { step: 0, done: false } }), go('/setup'))}>Run setup again</Button>
        <Button onClick={() => update({ ...DEFAULTS, setup: { step: 0, done: true }, connections: s.connections })}>Reset preferences</Button>
        <Button kind="danger" onClick={() => setWiping(true)}>Delete all my work</Button></div>
      {wiping && <Confirm title="Delete all your work?" body={`Every session, whiteboard, practice result and writing sample is deleted${edition() === 'static' ? ' from this browser' : ', here and in the saved copy'}. This can't be undone. Export first if you might want anything back.`} action="Delete everything" onYes={() => void deleteAll(s)} onClose={() => setWiping(false)} />}
    </>
  );
}

async function deleteAll(s: Prefs) {
  if (edition() !== 'static') await api('/api/records', { method: 'DELETE' }).catch(() => undefined);
  s.connections.forEach((c) => setSecret(c.id, ''));
  const account = await getMeta('account');
  await wipe();
  if (account) await setMeta('account', account);
  go('/');
}

function Account() {
  const [me, setMe] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [closing, setClosing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const { sync } = useSettings();
  const state = useSync();
  useEffect(() => void getMeta<string>('account').then((a) => setMe(a ?? null)), []);
  const enter = async (path: 'login' | 'signup') => {
    setError('');
    // On a shared computer, one person's work must not end up in another person's account.
    const before = await getMeta<string>('belongs-to');
    if (before && before !== name.toLowerCase() && (await list('session')).length) {
      return setError(`The work in this browser belongs to ${before}. Sign in as ${before}, or delete it under Data and privacy first.`);
    }
    try {
      const r = await api<{ name: string }>(`/api/account/${path}`, { json: { name, password } });
      await Promise.all([setMeta('account', r.name), setMeta('belongs-to', r.name), setMeta('sent', 0), setMeta('cursor', 0)]);
      setMe(r.name);
      setPassword('');
      void syncNow();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const clear = async () => {
    await syncNow();
    if (syncState().state !== 'idle') return setError("Your latest work couldn't be saved to the account, so nothing was cleared.");
    await api('/api/account/logout', { method: 'POST' });
    await wipe();
    setMe(null);
  };
  const leave = async () => {
    await setMeta('account', undefined);
    setMe(null);
    void syncNow();
  };
  if (me) {
    return (
      <>
        <p>Signed in as <strong>{me}</strong>. {state.state === 'failed' ? state.error : state.at ? `Last synced ${ago(state.at).toLowerCase()}.` : ''}</p>
        <Toggle label="Sync my work to this account" value={sync} onChange={(v) => (update({ sync: v }), void syncNow())} />
        <div className="row"><Button onClick={() => void api('/api/account/logout', { method: 'POST' }).then(leave)}>Sign out</Button><Button onClick={() => setClearing(true)}>Sign out and clear this browser</Button><Button kind="danger" onClick={() => setClosing(true)}>Delete my account</Button></div>
        {clearing && <Confirm title="Sign out and clear this browser?" body="Use this on a shared computer. Your work stays in your account and is removed from this browser." action="Sign out and clear" onYes={() => void clear().catch((e: Error) => setError(e.message))} onClose={() => setClearing(false)} />}
        {closing && <Confirm title="Delete your account?" body="The account and everything saved in it are deleted from the server. Work in this browser stays." action="Delete account" onYes={() => void api('/api/account', { method: 'DELETE' }).then(leave, (e: Error) => setError(e.message))} onClose={() => setClosing(false)} />}
        {error && <Notice kind="bad">{error}</Notice>}
      </>
    );
  }
  return (
    <form className="stack" onSubmit={(e) => (e.preventDefault(), void enter('login'))}>
      <p>An account is optional. It lets you open your work on another device. AI keys are never uploaded.</p>
      <Field label="Username">{(id) => <input id={id} required minLength={3} autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Password" hint="At least 10 characters. There is no email on file, so a forgotten password can't be reset.">{(id) => <input id={id} type="password" required minLength={10} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
      <div className="row"><Button kind="main" type="submit">Sign in</Button><Button disabled={name.length < 3 || password.length < 10} onClick={() => void enter('signup')}>Create account</Button></div>
      {error && <Notice kind="bad">{error}</Notice>}
    </form>
  );
}

function Computer() {
  const [info, setInfo] = useState<SystemReport | null>(null);
  const [pair, setPair] = useState<{ origin?: string; code?: string }>({});
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState('');
  const [off, setOff] = useState(false);
  useEffect(() => {
    void system().then(setInfo, () => undefined);
    void api<{ origin?: string; code?: string }>('/api/companion').then(setPair, () => undefined);
  }, []);
  const save = (value: string | null) => api<typeof pair>('/api/companion', { method: 'PUT', json: { origin: value } }).then(setPair, (e: Error) => setError(e.message));
  if (off) return <Notice>MathTutor has stopped. Open it again from the Start menu or its shortcut.</Notice>;
  return (
    <>
      {info && <p>Your work is stored in <code>{info.data_dir}</code>.</p>}
      <h2>Use this computer's AI from the MathTutor website</h2>
      <p>Pair one website address with this app. That site can then ask your Ollama models questions while this app is running. It can't download, change or delete models, or see your files.</p>
      {pair.code ? (
        <><p>Paired with <strong>{pair.origin}</strong>. On that site, connect Ollama with the address <code>{location.origin}/api/ollama</code> and this code: <code>{pair.code}</code></p><Button onClick={() => void save(null)}>Stop pairing</Button></>
      ) : (
        <form className="row" onSubmit={(e) => (e.preventDefault(), setError(''), void save(origin))}><input aria-label="Website address" type="url" required placeholder="https://your-mathtutor-site" value={origin} onChange={(e) => setOrigin(e.target.value)} /><Button type="submit">Pair</Button></form>
      )}
      {error && <Notice kind="bad">{error}</Notice>}
      <h2>Close MathTutor</h2>
      <Button onClick={() => void syncNow().then(() => api('/api/shutdown', { method: 'POST' })).then(() => setOff(true), (e: Error) => setError(e.message))}>Stop the app</Button>
    </>
  );
}
