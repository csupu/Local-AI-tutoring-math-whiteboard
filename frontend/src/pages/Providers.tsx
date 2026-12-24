import { useEffect, useState } from 'react';
import { edition, gb } from '../lib/edition';
import { testConnection, testReading } from '../lib/setup';
import { dropConnection, saveConnection, secret, setSecret, settings, update, useSettings, type Connection, type ConnectionKind } from '../lib/settings';
import { uid } from '../lib/store';
import { costsMoney, isLocal, models, type Model } from '../providers';
import { baseUrl, CARDS, type ProviderCard } from '../providers/catalog';
import { chatgptLogin, chatgptLogout, chatgptStatus, type ChatGptStatus } from '../providers/chatgpt';
import { pullModel } from '../providers/ollama';
import { startOpenRouterLogin } from '../providers/openrouter';
import { loadReader, useReader } from '../recognition/comer';
import { BUILT_IN } from '../recognition/engines';
import { Button, Confirm, Dialog, Field, Notice, Toggle } from '../ui/kit';

export default function Providers() {
  return (
    <main className="page">
      <h1>AI providers</h1>
      <p className="lead">Connect as many as you like and switch whenever you want. Your keys stay in this browser and go only to the service they belong to.</p>
      <ProviderList />
    </main>
  );
}

export function ProviderList() {
  const s = useSettings();
  const [open, setOpen] = useState<{ card: ProviderCard; conn?: Connection } | null>(null);
  const custom = s.connections.filter((c) => c.kind === 'custom');
  return (
    <>
      <Toggle label="Keep everything on this computer" hint="Blocks every cloud provider, even ones that are connected." value={s.localOnly} onChange={(localOnly) => update({ localOnly })} />
      <Toggle label="Let backups cost money" hint="Off means MathTutor never falls back to a paid model by itself. A paid model you pick yourself still works." value={s.paidFallback} onChange={(paidFallback) => update({ paidFallback })} />
      <ul className="providers">
        {CARDS.map((card) => {
          const conn = card.kind === 'custom' ? undefined : s.connections.find((c) => c.kind === card.kind);
          return <Card key={card.kind} card={card} conn={conn} onOpen={() => setOpen({ card, conn })} />;
        })}
        {custom.map((c) => <Card key={c.id} card={{ ...CARDS.find((x) => x.kind === 'custom')!, name: c.label || 'Your service', summary: c.url ?? '' }} conn={c} onOpen={() => setOpen({ card: CARDS.find((x) => x.kind === 'custom')!, conn: c })} />)}
      </ul>
      {open && <Setup card={open.card} conn={open.conn} onClose={() => setOpen(null)} />}
    </>
  );
}

function Card({ card, conn, onOpen }: { card: ProviderCard; conn?: Connection; onOpen: () => void }) {
  const reader = useReader();
  const { localOnly } = useSettings();
  const tested = conn?.tested;
  const status = card.kind === 'none' ? 'Always available'
    : card.kind === 'comer' ? (reader.state === 'ready' ? 'Ready' : reader.state === 'loading' ? 'Downloading…' : reader.state === 'failed' ? 'Not available' : 'Downloads when first used')
      : !conn ? 'Not connected' : !tested ? 'Not tested' : tested.ok ? 'Connected when last tested' : 'Not working';
  const good = card.kind === 'none' || (card.kind === 'comer' ? reader.state === 'ready' : tested?.ok);
  const blocked = localOnly && conn && !isLocal(conn);
  return (
    <li className="provider">
      <div className="provider-head">
        <h2>{card.name}</h2>
        <span className={`state ${good ? 'good' : tested && !tested.ok ? 'bad' : ''}`}>{blocked ? 'Blocked by your privacy choice' : status}</span>
      </div>
      <p>{card.summary}</p>
      <dl>
        <div><dt>Runs on</dt><dd>{card.where}</dd></div>
        <div><dt>Reads handwriting</dt><dd>{card.reads}</dd></div>
        <div><dt>Tutors</dt><dd>{card.tutors}</dd></div>
        <div><dt>Sign-in</dt><dd>{card.signIn}</dd></div>
        <div><dt>Free use</dt><dd>{card.free}</dd></div>
        <div><dt>Extra charges</dt><dd>{card.charges}</dd></div>
        <div><dt>Setting up</dt><dd>{card.effort === 'None' ? 'Nothing to do' : card.effort}</dd></div>
      </dl>
      {tested && !tested.ok && <Notice kind="bad">{tested.note}</Notice>}
      {card.kind === 'comer' ? <Button disabled={reader.state === 'loading' || reader.state === 'ready'} onClick={() => void loadReader().catch(() => undefined)}>{reader.state === 'ready' ? 'Downloaded' : 'Download now (8 MB)'}</Button>
        : card.kind !== 'none' && <Button kind={conn ? 'plain' : 'main'} onClick={onOpen}>{conn ? 'Manage' : 'Connect'}</Button>}
    </li>
  );
}

function Setup({ card, conn, onClose }: { card: ProviderCard; conn?: Connection; onClose: () => void }) {
  const kind = card.kind as ConnectionKind;
  const [draft, setDraft] = useState<Connection>(conn ?? { id: kind === 'custom' ? `custom-${uid().slice(0, 6)}` : kind, kind });
  const [key, setKey] = useState(secret(draft.id));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; note: string } | null>(conn?.tested ?? null);
  const [found, setFound] = useState<Model[]>([]);
  const [removing, setRemoving] = useState(false);
  const local = edition() === 'local';
  const signsIn = kind === 'chatgpt';
  const needsKey = !signsIn && kind !== 'ollama';

  useEffect(() => {
    if (conn?.tested?.ok) void models(conn).then(setFound, () => undefined);
  }, [conn]);

  const connect = async () => {
    setBusy(true);
    setResult(null);
    setSecret(draft.id, key.trim());
    saveConnection(draft);
    const r = await testConnection(draft);
    setFound(r.models);
    setResult(r);
    if (r.ok) chooseIfEmpty(draft, r.models);
    setBusy(false);
  };

  return (
    <Dialog title={conn ? card.name : `Connect ${card.name}`} onClose={onClose}>
      {card.guide && <ol className="numbered">{card.guide.map((g) => <li key={g}>{g}</li>)}</ol>}
      {card.privacy && <Notice>{card.privacy}</Notice>}
      {card.metered && <Notice kind="warn">{card.charges}</Notice>}
      {signsIn && (local ? <ChatGpt onReady={connect} /> : <Notice kind="warn">This needs the downloaded app. On the website, open a session and choose <strong>Use another AI by copy and paste</strong>.</Notice>)}
      {kind === 'openrouter' && <Button kind="main" onClick={() => void startOpenRouterLogin()}>Sign in with OpenRouter</Button>}
      {card.handoff && !signsIn && <Notice><strong>No key?</strong> {card.handoff.note} Open a session and choose <strong>Use another AI by copy and paste</strong>.</Notice>}
      <form className="stack" onSubmit={(e) => (e.preventDefault(), void connect())}>
        {kind === 'custom' && (
          <Field label="Name">{(id) => <input id={id} value={draft.label ?? ''} placeholder="My model server" onChange={(e) => setDraft({ ...draft, label: e.target.value })} />}</Field>
        )}
        {(kind === 'custom' || kind === 'ollama') && (
          <Field label="Address" hint={kind === 'ollama' && !local ? 'On this website, Ollama must allow this page. The Help page explains both ways to do that.' : undefined}>
            {(id) => <input id={id} type="url" required={kind === 'custom'} value={draft.url ?? ''} placeholder={kind === 'ollama' ? baseUrl(draft) || 'http://localhost:11434' : 'http://localhost:1234/v1'} onChange={(e) => setDraft({ ...draft, url: e.target.value.trim() || undefined })} />}
          </Field>
        )}
        {needsKey && (
          <Field label={kind === 'custom' ? 'Key, if the service needs one' : 'Key'} hint={card.keyUrl && <a href={card.keyUrl} target="_blank" rel="noreferrer noopener">Get a key from {card.name}</a>}>
            {(id) => <input id={id} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />}
          </Field>
        )}
        {kind === 'ollama' && !local && (
          <Field label="Pairing code, if you use the MathTutor app as a companion">{(id) => <input id={id} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />}</Field>
        )}
        {(kind === 'custom' || kind === 'ollama') && (
          <details>
            <summary>Advanced</summary>
            {kind === 'custom' && <Toggle label="Its models can read images" value={draft.vision ?? false} onChange={(vision) => setDraft({ ...draft, vision })} />}
            {kind === 'ollama' && <Field label="Context size (tokens)" hint="Larger uses more memory. The usual value is 8192.">{(id) => <input id={id} type="number" min={2048} max={131072} step={1024} value={draft.context ?? 8192} onChange={(e) => setDraft({ ...draft, context: Number(e.target.value) || undefined })} />}</Field>}
            <Field label="Give up after (seconds)">{(id) => <input id={id} type="number" min={5} max={900} value={draft.timeout ?? 120} onChange={(e) => setDraft({ ...draft, timeout: Number(e.target.value) || undefined })} />}</Field>
          </details>
        )}
        {(!signsIn || local) && <Button kind={signsIn ? 'plain' : 'main'} type="submit" disabled={busy || (needsKey && kind !== 'custom' && !key.trim())}>{busy ? 'Testing…' : conn ? 'Save and test' : signsIn ? 'Test the connection' : 'Connect'}</Button>}
      </form>
      {result && <Notice kind={result.ok ? 'good' : 'bad'}>{result.note}</Notice>}
      {kind === 'ollama' && result?.ok !== undefined && <OllamaModels c={draft} found={found} onChange={() => void connect()} />}
      {found.length > 0 && kind !== 'ollama' && <ModelList c={draft} found={found} />}
      {conn && <Button kind="danger" onClick={() => setRemoving(true)}>Remove this connection</Button>}
      {removing && <Confirm title={`Remove ${card.name}?`} body="Its key is deleted from this browser. Your work is not affected." action="Remove" onYes={() => {
        if (kind === 'chatgpt') void chatgptLogout().catch(() => undefined);
        dropConnection(draft.id);
        onClose();
      }} onClose={() => setRemoving(false)} />}
    </Dialog>
  );
}

/** The first provider someone connects should start working without another trip to Settings. */
function chooseIfEmpty(c: Connection, found: Model[]) {
  const s = settings();
  const free = found.filter((m) => !costsMoney(c, m.id) && !(s.localOnly && !isLocal(c, m.id)));
  const pick = (list: Model[]) => list.find((m) => /gemma-?4|flash|qwen-?3\.[5-9]/i.test(m.id) && !/lite|nano/i.test(m.id)) ?? list[0];
  const tutor = pick(free), reader = pick(free.filter((m) => m.vision));
  if (tutor && !s.tutor) update({ tutor: `${c.id}/${tutor.id}` });
  if (reader && (!s.recognition.primary || s.recognition.primary === BUILT_IN)) {
    update({ recognition: { ...s.recognition, primary: `${c.id}/${reader.id}`, backups: [BUILT_IN, ...s.recognition.backups.filter((b) => b !== BUILT_IN)] } });
  }
}

function ModelList({ c, found }: { c: Connection; found: Model[] }) {
  const s = useSettings();
  const [chosen, setChosen] = useState((s.tutor.startsWith(`${c.id}/`) && s.tutor.slice(c.id.length + 1)) || found[0].id);
  const [test, setTest] = useState<{ ok: boolean; note: string } | 'busy' | null>(null);
  const ref = `${c.id}/${chosen}`;
  const model = found.find((m) => m.id === chosen);
  return (
    <section className="stack">
      <Field label="Model">{(id) => (
        <select id={id} value={chosen} onChange={(e) => (setChosen(e.target.value), setTest(null))}>
          {found.map((m) => <option key={m.id} value={m.id}>{m.name}{m.free ? ' (free)' : ''}{m.vision ? ', reads images' : ''}</option>)}
        </select>
      )}</Field>
      <div className="row">
        <Button onClick={() => update({ tutor: ref })} disabled={s.tutor === ref}>{s.tutor === ref ? 'Is your tutor' : 'Use as tutor'}</Button>
        <Button onClick={() => update({ recognition: { ...s.recognition, primary: ref } })} disabled={s.recognition.primary === ref || model?.vision === false}>{s.recognition.primary === ref ? 'Reads your handwriting' : 'Use for handwriting'}</Button>
        <Button disabled={test === 'busy' || model?.vision === false} onClick={() => {
          setTest('busy');
          void testReading(ref).then(setTest);
        }}>{test === 'busy' ? 'Testing…' : 'Test reading'}</Button>
      </div>
      {costsMoney(c, chosen) && <p className="hint">Using or testing this model may be billed to your account.</p>}
      {test && test !== 'busy' && <Notice kind={test.ok ? 'good' : 'bad'}>{test.note}</Notice>}
    </section>
  );
}

const SUGGESTED = [
  { id: 'gemma4:12b', size: '8 GB', about: 'Best tested balance for reading and tutoring. Needs about 9 GB of graphics memory.' },
  { id: 'qwen3.5:4b', size: '3.4 GB', about: 'Smaller. For graphics cards with 6 GB, or patient use without one. Not yet measured by us.' },
];

function OllamaModels({ c, found, onChange }: { c: Connection; found: Model[]; onChange: () => void }) {
  const [ask, setAsk] = useState<(typeof SUGGESTED)[number] | null>(null);
  const [progress, setProgress] = useState<{ id: string; done: number; total: number; stop: AbortController } | null>(null);
  const [error, setError] = useState('');
  const pull = async (id: string) => {
    const stop = new AbortController();
    setError('');
    setProgress({ id, done: 0, total: 0, stop });
    try {
      await pullModel(c, id, (done, total) => setProgress({ id, done, total, stop }), stop.signal);
      onChange();
    } catch (e) {
      if (!stop.signal.aborted) setError((e as Error).message);
    }
    setProgress(null);
  };
  const missing = SUGGESTED.filter((m) => !found.some((f) => f.id === m.id));
  return (
    <section className="stack">
      {found.length > 0 && <ModelList c={c} found={found} />}
      {edition() === 'local' && missing.length > 0 && (
        <details open={!found.length}>
          <summary>Download a model</summary>
          <ul className="plain-list">
            {missing.map((m) => <li key={m.id}><div><strong>{m.id}</strong>, {m.size}<p className="hint">{m.about}</p></div><Button disabled={Boolean(progress)} onClick={() => setAsk(m)}>Download</Button></li>)}
          </ul>
        </details>
      )}
      {progress && (
        <div>
          <progress value={progress.done} max={progress.total || 1} aria-label={`Downloading ${progress.id}`} />
          <p className="row">{progress.total ? `${gb(progress.done)} of ${gb(progress.total)}` : 'Starting…'} <Button onClick={() => progress.stop.abort()}>Stop</Button></p>
        </div>
      )}
      {error && <Notice kind="bad">{error}</Notice>}
      {ask && <Confirm title={`Download ${ask.id}?`} body={`This downloads about ${ask.size} and keeps it on your disk. Ollama stores it and you can delete it there later.`} action="Download" onYes={() => void pull(ask.id)} onClose={() => setAsk(null)} />}
    </section>
  );
}

function ChatGpt({ onReady }: { onReady: () => Promise<void> }) {
  const [state, setState] = useState<ChatGptStatus | null>(null);
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  useEffect(() => void chatgptStatus().then(setState, (e: Error) => setError(e.message)), []);
  useEffect(() => {
    if (!waiting) return;
    const look = setInterval(() => void chatgptStatus().then((s) => {
      setState(s);
      if (s.signed_in) {
        setWaiting(false);
        if (s.plan) void onReady();
      }
    }, () => undefined), 2000);
    return () => clearInterval(look);
  }, [waiting, onReady]);
  const login = async () => {
    try {
      const { url } = await chatgptLogin();
      window.open(url, '_blank', 'noopener');
      setWaiting(true);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  if (error) return <Notice kind="bad">{error}</Notice>;
  if (state?.signed_in) {
    return (
      <div className="stack">
        <Notice kind={state.plan ? 'good' : 'warn'}>Signed in{state.email ? ` as ${state.email}` : ''}. {state.plan ? 'MathTutor may use your plan.' : 'This account did not allow plan use, which needs Plus or Pro.'}</Notice>
        <Button onClick={() => void chatgptLogout().then((r) => {
          setState({ signed_in: false, email: null, plan: false });
          if (!r.revoked) setError('Signed out here. To be sure, also remove MathTutor in your ChatGPT security settings.');
        })}>Sign out</Button>
      </div>
    );
  }
  return <Button kind="main" disabled={waiting} onClick={() => void login()}>{waiting ? 'Waiting for ChatGPT…' : 'Sign in with ChatGPT'}</Button>;
}
