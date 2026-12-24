import { useState } from 'react';
import { edition, system } from '../lib/edition';
import { math } from '../lib/math';
import { settings } from '../lib/settings';
import { nameOf, models } from '../providers';
import { loadReader } from '../recognition/comer';
import { attempts } from '../recognition/manager';
import { Button, StatusMark } from '../ui/kit';
import { startDemo } from '../lib/demo';
import { go } from '../ui/router';
import Benchmark from './Benchmark';
import Tutorial from './Tutorial';

interface Result {
  what: string;
  ok: boolean;
  note: string;
}

async function diagnose(): Promise<Result[]> {
  const run = async (what: string, f: () => Promise<string>): Promise<Result> => {
    try {
      return { what, ok: true, note: await f() };
    } catch (e) {
      return { what, ok: false, note: (e as Error).message };
    }
  };
  return Promise.all([
    run('Saving work', async () => {
      const e = await navigator.storage?.estimate?.();
      return e?.usage !== undefined ? `Working. ${(e.usage / 1e6).toFixed(1)} MB used.` : 'Working.';
    }),
    run('Step checker', async () => {
      const r = await math('check', { lines: ['2x=6', 'x=3', 'x=4'] });
      if (r.steps[1].status !== 'verified' || r.steps[2].status !== 'incorrect') throw new Error('It gave a wrong result.');
      return 'Working. It passed a right step and caught a wrong one.';
    }),
    run('Built-in reader', async () => (await loadReader(), 'Downloaded and ready.')),
    ...(edition() === 'local' ? [run('Ollama', async () => {
      const { ollama } = await system();
      if (!ollama.running) throw new Error(ollama.installed ? 'Installed but not running.' : 'Not installed.');
      return `Running, version ${ollama.version}.`;
    })] : []),
    ...settings().connections.map((c) => run(nameOf(c), async () => `${(await models(c, true)).length} models available.`)),
  ]);
}

export default function Help({ part }: { part?: string }) {
  const [results, setResults] = useState<Result[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (part === 'tutorial') return <main className="page"><p><a href="#/help">Help</a></p><h1>Tutorial</h1><Tutorial /></main>;
  if (part === 'benchmark') return <main className="page"><p><a href="#/help">Help</a></p><h1>Score handwriting readers</h1><Benchmark /></main>;
  const log = attempts();
  return (
    <main className="page help">
      <h1>Help and diagnostics</h1>
      <div className="row"><a className="button main" href="#/help/tutorial">Open the tutorial</a><Button onClick={() => void startDemo().then((id) => go(`/board/${id}`))}>Open the demo</Button><a className="button plain" href="#/setup">Run setup</a></div>
      <section>
        <h2>Check that everything works</h2>
        <Button disabled={busy} onClick={() => {
          setBusy(true);
          void diagnose().then(setResults).finally(() => setBusy(false));
        }}>{busy ? 'Checking…' : 'Run the checks'}</Button>
        {results && <ul className="checks-list">{results.map((r) => <li key={r.what}><StatusMark status={r.ok ? 'verified' : 'incorrect'} /><strong>{r.what}</strong><span>{r.note}</span></li>)}</ul>}
        {log.length > 0 && <p className="hint">{log.filter((a) => a.error).length} of the last {log.length} readings failed. To see why, open a whiteboard and choose How it was read.</p>}
        <p><a href="#/help/benchmark">Score handwriting readers on known writing</a></p>
      </section>
      <section>
        <h2>Questions</h2>
        <details><summary>My handwriting isn't read</summary><p>Look at the reading status at the top of the whiteboard. If it says no reader is chosen, pick one there. If lines fail, open <strong>How it was read</strong> to see the picture that was sent and the exact reply. Writing a little larger, with clear space between lines, helps every reader. The built-in reader does not read sentences.</p></details>
        <details><summary>It read something wrong</summary><p>Press the mark beside the line, or open it under My steps, and type what you wrote. Your version is never replaced by a later reading.</p></details>
        <details><summary>A right step was marked wrong</summary><p>Check the text first, because a misread symbol is the usual cause. If the line begins a different problem, open it and turn on <strong>A new problem starts here</strong>. A question mark means the checker could not decide, not that you are wrong.</p></details>
        <details id="local" open={part === 'local'}><summary>How do I run everything on my own computer?</summary><p>Download MathTutor for Windows from the project's Releases page, run the installer, and open it from the Start menu. For local AI also install Ollama from ollama.com. Setup finds it and offers a model. Without Ollama, the built-in reader and the checker still work.</p></details>
        <details><summary>How does this website use Ollama on my computer?</summary><p>The simplest way is the downloaded app: open its Settings, This computer, and pair this site's address. You then enter the address and code it shows. You can instead allow this site in Ollama itself by setting <code>OLLAMA_ORIGINS</code> to <code>{location.origin}</code> and restarting Ollama. Never open Ollama's port to the internet.</p></details>
        <details><summary>Where is the whiteboard from my earlier version?</summary><p>MathTutor copies it into Sessions the first time it starts, and leaves the original alone. If it isn't there, open <code>http://127.0.0.1:5173</code> instead of <code>localhost</code>, because browsers keep the two apart. Export it there and import it here.</p></details>
        <details><summary>Does it work offline?</summary><p>After the first visit, yes: the whiteboard, saved work, practice and checking work offline{edition() === 'static' ? ' once the math engine has been used one time' : ''}. The built-in reader needs one download. Cloud providers need the internet.</p></details>
        <details><summary>Which keys work on the whiteboard?</summary><p>V select, H move, P pen, N pencil, M highlighter, E eraser, T text, L line, A arrow, R rectangle, O ellipse, G triangle. Ctrl+Z undoes, Ctrl+Y redoes, Delete removes the selection, and Ctrl+V pastes a screenshot.</p></details>
      </section>
      <p className="hint">Edition: {edition() === 'local' ? 'downloaded app' : edition() === 'hosted' ? 'website with accounts' : 'website'}, version {__APP_VERSION__}. <a href="./licenses.txt">Licenses of the software inside</a></p>
    </main>
  );
}
