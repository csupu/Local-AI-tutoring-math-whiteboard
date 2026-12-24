/**
 * Scores readers through the real app, exactly as a student's browser would run them.
 *   node scripts/benchmark/run.mjs samples.json results.json comer ollama/gemma4:12b as-set-up
 * MathTutor must be running. Set MATHTUTOR_URL if it is not at http://localhost:5173.
 * MATHTUTOR_LIMIT=60 scores an even spread of that many lines.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../frontend/package.json', import.meta.url))('@playwright/test');
const [input, output, ...readers] = process.argv.slice(2);
const url = process.env.MATHTUTOR_URL ?? 'http://localhost:5173';
const file = JSON.parse(readFileSync(input, 'utf8'));
const limit = Number(process.env.MATHTUTOR_LIMIT) || file.samples.length;
const step = Math.max(1, file.samples.length / limit);
file.samples = Array.from({ length: Math.min(limit, file.samples.length) }, (_, i) => file.samples[Math.floor(i * step)]);

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined) });
const page = await browser.newPage();
const main = readers.find((r) => r.includes('/')) ?? 'comer';
await page.addInitScript((primary) => localStorage.setItem('mathtutor.settings', JSON.stringify({
  setup: { step: 0, done: true }, connections: [{ id: 'ollama', kind: 'ollama' }],
  recognition: { primary, backups: primary === 'comer' ? [] : ['comer'], crossCheck: false, enhance: true, history: false },
  ink: { width: 4, smoothing: true, imageWidth: Number(new URLSearchParams(location.search).get('w')) || 8 },
})), main);
await page.goto(`${url}/?w=${process.env.MATHTUTOR_LINE ?? 8}#/help/benchmark`);
await page.locator('input[type=file]').setInputFiles({ name: input.split(/[\\/]/).pop(), mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
const names = { comer: 'Built-in reader', 'as-set-up': 'As set up, with backups' };
const boxes = page.locator('.benchmark .check');
await page.getByText(`${file.samples.length} lines from`).waitFor();
for (const r of readers) {
  const box = boxes.filter({ hasText: names[r] ?? `${r.split('/').slice(1).join('/')} (` }).locator('input');
  await box.waitFor();
  await box.check();
}
if (!readers.includes('comer')) await boxes.filter({ hasText: 'Built-in reader' }).locator('input').uncheck();
await page.getByRole('button', { name: 'Score the readers' }).click();
const save = page.getByRole('button', { name: 'Save the results' });
await save.waitFor({ timeout: 30 * 60_000 });
const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
const result = JSON.parse(readFileSync(await download.path(), 'utf8'));
result.kinds = file.samples.map((s) => s.kind);
const loaded = await fetch('http://localhost:11434/api/ps').then((r) => r.json()).catch(() => ({ models: [] }));
result.memory = Object.fromEntries((loaded.models ?? []).map((m) => [m.name, { total: m.size, graphicsCard: m.size_vram }]));
writeFileSync(output, JSON.stringify(result, null, 1));
console.log(await page.locator('.benchmark table').first().innerText());
console.log(await page.locator('.benchmark table').nth(1).innerText().catch(() => ''));
console.log('Model memory in bytes:', result.memory);
await browser.close();
