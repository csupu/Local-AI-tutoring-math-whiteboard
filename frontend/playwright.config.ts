import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const python = process.env.PYTHON ?? (process.platform === 'win32' ? '..\\backend\\.venv\\Scripts\\python.exe' : 'python3');
const serve = (port: number, edition: string) => ({
  command: `${python} ../backend/main.py --no-browser`,
  url: `http://127.0.0.1:${port}/api/info`,
  // A throwaway database, so tests never touch real work.
  env: { MATHTUTOR_PORT: String(port), MATHTUTOR_EDITION: edition, MATHTUTOR_HOST: '127.0.0.1', MATHTUTOR_DATA: mkdtempSync(join(tmpdir(), 'mathtutor-test-')) },
});

/** Run `npm run build` first: these tests use the built pages. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 4,
  fullyParallel: true,
  reporter: 'list',
  use: { channel: process.platform === 'win32' ? 'msedge' : undefined, baseURL: 'http://localhost:5190', viewport: { width: 1440, height: 900 } },
  webServer: [serve(5190, 'local'), serve(5191, 'hosted')],
});
