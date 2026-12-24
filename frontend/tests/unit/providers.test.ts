import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DEFAULTS, setSecret, update, type Connection } from '../../src/lib/settings';
import { chat, costsMoney, models } from '../../src/providers';

const connections: Connection[] = [
  { id: 'ollama', kind: 'ollama' }, { id: 'gemini', kind: 'gemini' }, { id: 'openai', kind: 'openai' }, { id: 'anthropic', kind: 'anthropic' },
  { id: 'far', kind: 'custom', url: 'http://example.com/v1' }, { id: 'openrouter', kind: 'openrouter' },
];
let calls: { url: string; init: RequestInit }[] = [];
const answer = (make: (url: string) => Response) => vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => (calls.push({ url: String(url), init }), Promise.resolve(make(String(url))))));
const sse = (...rows: unknown[]) => new Response(rows.map((r) => `data: ${JSON.stringify(r)}\n\n`).join(''));
const say = [{ role: 'user' as const, text: 'hi' }];

beforeEach(() => {
  calls = [];
  update({ ...structuredClone(DEFAULTS), connections });
  for (const c of ['gemini', 'openai', 'anthropic', 'openrouter']) setSecret(c, 'test-key');
});
afterEach(() => vi.unstubAllGlobals());

// Regression: replies used to be lost unless someone was listening to the stream.
test('whole replies arrive without a stream listener', async () => {
  answer((url) => (url.includes('/api/chat') ? new Response('{"message":{"content":"3x"}}\n{"message":{"content":" = 9"},"done":true}\n') : sse({ choices: [{ delta: { content: '3x' } }] }, { choices: [{ delta: { content: ' = 9' } }] })));
  expect((await chat('ollama/m', { messages: say })).text).toBe('3x = 9');
  expect((await chat('gemini/m', { messages: say })).text).toBe('3x = 9');
  answer(() => sse({ type: 'content_block_delta', delta: { type: 'text_delta', text: '3x' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: ' = 9' } }));
  expect((await chat('anthropic/m', { messages: say })).text).toBe('3x = 9');
});

test('local-only sends nothing to the cloud', async () => {
  answer(() => sse());
  update({ localOnly: true });
  await expect(chat('gemini/m', { messages: say })).rejects.toMatchObject({ kind: 'blocked' });
  await expect(chat('ollama/gpt-oss:120b-cloud', { messages: say })).rejects.toMatchObject({ kind: 'blocked' });
  expect(calls).toHaveLength(0);
});

test('unprotected addresses outside this computer are refused', async () => {
  answer(() => sse());
  await expect(chat('far/m', { messages: say })).rejects.toMatchObject({ kind: 'blocked' });
  expect(calls).toHaveLength(0);
});

test('failures are told apart', async () => {
  for (const [status, body, kind] of [[401, 'bad key', 'auth'], [429, 'slow down', 'rate_limit'], [429, 'insufficient_quota', 'quota'], [404, 'model not found', 'model'], [500, 'oops', 'server']] as const) {
    answer(() => new Response(body, { status }));
    await expect(chat('openai/m', { messages: say })).rejects.toMatchObject({ kind });
  }
  answer(() => sse({ choices: [{ delta: {} }] }));
  await expect(chat('openai/m', { messages: say })).rejects.toMatchObject({ kind: 'empty' });
});

test('a model known not to see pictures is never sent one', async () => {
  answer((url) => (url.endsWith('/api/tags') ? Response.json({ models: [{ name: 'words', size: 1 }] }) : url.endsWith('/api/show') ? Response.json({ capabilities: ['completion'] }) : sse()));
  await models(connections[0], true);
  calls = [];
  await expect(chat('ollama/words', { messages: [{ role: 'user', text: 'read', images: ['data:image/png;base64,AA=='] }] })).rejects.toMatchObject({ kind: 'no_vision' });
  expect(calls).toHaveLength(0);
});

test('only free models count as free', () => {
  const by = (id: string) => connections.find((c) => c.id === id)!;
  expect(costsMoney(by('openrouter'), 'x/y:free')).toBe(false);
  expect(costsMoney(by('openrouter'), 'x/y')).toBe(true);
  expect(costsMoney(by('openai'), 'any')).toBe(true);
  expect(costsMoney(by('ollama'), 'any')).toBe(false);
});
