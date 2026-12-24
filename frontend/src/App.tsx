import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useSystemDark } from './ui/theme';
import { update, useSettings } from './lib/settings';
import { useList } from './lib/store';
import { useSync } from './lib/sync';
import { isTopic } from './lib/topics';
import type { Session } from './lib/types';
import Icon, { type IconName } from './ui/Icon';
import { Button, IconButton, Notice } from './ui/kit';
import { useRoute } from './ui/router';
import Landing from './pages/Landing';

const Home = lazy(() => import('./pages/Home'));
const Workspace = lazy(() => import('./pages/workspace/Workspace'));
const Sessions = lazy(() => import('./pages/Sessions'));
const Practice = lazy(() => import('./pages/Practice'));
const Progress = lazy(() => import('./pages/Progress'));
const Library = lazy(() => import('./pages/Library').then((m) => ({ default: m.Library })));
const Topic = lazy(() => import('./pages/Library').then((m) => ({ default: m.Topic })));
const Providers = lazy(() => import('./pages/Providers'));
const Settings = lazy(() => import('./pages/Settings'));
const Help = lazy(() => import('./pages/Help'));
const Setup = lazy(() => import('./pages/Setup'));

const NAV: [string, string, IconName][] = [
  ['home', 'Home', 'home'], ['sessions', 'Sessions', 'folder'], ['practice', 'Practice', 'practice'], ['progress', 'Progress', 'progress'],
  ['library', 'Library', 'book'], ['providers', 'AI providers', 'plug'], ['settings', 'Settings', 'gear'], ['help', 'Help', 'help'],
];

export default function App() {
  const { path, query } = useRoute();
  const s = useSettings();
  const systemDark = useSystemDark();
  const dark = s.theme === 'dark' || (s.theme === 'system' && systemDark);
  const [page = '', id] = path;
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  useEffect(() => {
    if (page !== 'board') window.scrollTo(0, 0);
  }, [page, id]);
  const sessions = useList<Session>('session');

  if (page === 'board' && id) return <Guard key={id}><Suspense fallback={<main className="loading">Opening your whiteboard…</main>}><Workspace id={id} /></Suspense></Guard>;
  if (page === '') return <><Bare dark={dark} /><Landing returning={s.setup.done || Boolean(sessions?.length)} /></>;
  const body = {
    home: <Home />, sessions: <Sessions />, practice: <Practice key={query.get('topic')} start={query.get('topic') ?? undefined} />, progress: <Progress />,
    library: id && isTopic(id) ? <Topic id={id} /> : <Library />, providers: <Providers />, settings: <Settings tab={id} />, help: <Help part={id} />, setup: <Setup />,
  }[page] ?? <main className="page"><h1>That page doesn't exist</h1><a className="button main" href="#/home">Go home</a></main>;
  if (page === 'setup') return <><Bare dark={dark} /><Guard key={page}><Suspense fallback={null}>{body}</Suspense></Guard></>;
  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <a className="brand" href="#/home">MathTutor</a>
        {NAV.map(([to, label, icon]) => <a key={to} href={`#/${to}`} aria-current={page === to ? 'page' : undefined}><Icon name={icon} /><span>{label}</span></a>)}
        <Theme dark={dark} />
        <Saved />
      </nav>
      <Guard key={page}><Suspense fallback={<main className="loading">Loading…</main>}>{body}</Suspense></Guard>
    </div>
  );
}

const Theme = ({ dark }: { dark: boolean }) => <IconButton icon={dark ? 'sun' : 'moon'} label={dark ? 'Use light colors' : 'Use dark colors'} onClick={() => update({ theme: dark ? 'light' : 'dark' })} />;
const Bare = ({ dark }: { dark: boolean }) => <header className="bare-top"><a className="brand" href="#/">MathTutor</a><Theme dark={dark} /></header>;

function Saved() {
  const { state, error } = useSync();
  return state === 'failed' ? <p className="sync" title={error}>Saved here, but the second copy isn't up to date.</p> : null;
}

/** A crash on one page leaves the others, and all saved work, reachable. */
class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null };
  static getDerivedStateFromError = (error: Error) => ({ error });
  override render() {
    const { error } = this.state as { error: Error | null };
    if (!error) return this.props.children;
    return (
      <main className="page">
        <h1>This page stopped working</h1>
        <p>Your saved work is safe. Reload to try again, or go to your sessions and export a copy.</p>
        <Notice kind="bad">{error.message}</Notice>
        <div className="row"><Button kind="main" onClick={() => location.reload()}>Reload</Button><a className="button plain" href="#/sessions">Sessions</a></div>
      </main>
    );
  }
}

/** Shown once when a new version has been downloaded in the background. */
export function UpdateBar({ onReload }: { onReload: () => void }) {
  const [shown, setShown] = useState(true);
  return shown ? <div className="update-bar" role="status">A new version is ready. <Button onClick={onReload}>Reload</Button><IconButton icon="close" label="Later" onClick={() => setShown(false)} /></div> : null;
}
