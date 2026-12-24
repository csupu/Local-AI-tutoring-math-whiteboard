import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/atkinson-hyperlegible-next';
import 'katex/dist/katex.min.css';
import App, { UpdateBar } from './App';
import './index.css';
import { adoptOldBoard } from './lib/data';
import { detectEdition } from './lib/edition';
import { startSync } from './lib/sync';
import { finishOpenRouterLogin } from './providers/openrouter';

const root = createRoot(document.getElementById('root')!);
const reload = registerSW({
  onNeedRefresh: () => {
    const bar = document.body.appendChild(document.createElement('div'));
    createRoot(bar).render(<UpdateBar onReload={() => void reload(true)} />);
  },
});

void (async () => {
  await detectEdition();
  await finishOpenRouterLogin().catch(() => false);
  await adoptOldBoard().catch(() => null);
  startSync();
  root.render(<StrictMode><App /></StrictMode>);
})();
