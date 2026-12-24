/** Models on this computer. The plain website reaches them through a paired MathTutor app or directly. */

import { secret, type Connection } from '../lib/settings';
import { baseUrl } from './catalog';
import { base64, fail, lines, request } from './http';
import type { Adapter, ChatRequest, Model } from './types';

/** One size for every request: changing it makes Ollama reload the model. */
const CONTEXT = 8192;

const headers = (c: Connection) => {
  const code = secret(c.id);
  return { 'content-type': 'application/json', ...(code ? { authorization: `Bearer ${code}` } : {}) };
};

// Some Qwen builds ignore `think: false` and spend the whole reply thinking.
// Handing them a finished thought makes them answer straight away.
const stubborn = new Set<string>();

async function run(c: Connection, r: ChatRequest & { signal: AbortSignal }, skipThinking: boolean) {
  const stop = new AbortController();
  const messages: object[] = r.messages.map((m) => ({ role: m.role, content: m.text, ...(m.images?.length ? { images: m.images.map(base64) } : {}) }));
  if (skipThinking) messages.push({ role: 'assistant', content: '</think>\n\n' });
  const reply = await request(`${baseUrl(c)}/api/chat`, {
    method: 'POST', headers: headers(c), signal: AbortSignal.any([r.signal, stop.signal]),
    body: JSON.stringify({
      model: r.model, messages, stream: true, think: false, keep_alive: '20m', format: r.schema,
      options: { num_ctx: c.context || CONTEXT, temperature: r.schema || r.maxTokens ? 0 : 0.4, num_predict: r.maxTokens ?? 2048 },
    }),
  });
  let text = '';
  let thought = 0;
  let tokens: { input: number; output: number } | undefined;
  for await (const line of lines(reply)) {
    const e = JSON.parse(line) as { error?: string; message?: { content?: string; thinking?: string }; prompt_eval_count?: number; eval_count?: number };
    if (e.error) throw fail(/image|vision/i.test(e.error) ? 'no_vision' : 'server', e.error);
    if (e.message?.thinking && !text && ++thought > 12 && !skipThinking) {
      stop.abort();
      return null;
    }
    if (e.eval_count) tokens = { input: e.prompt_eval_count ?? 0, output: e.eval_count };
    if (e.message?.content) {
      text += e.message.content;
      r.onText?.(text.replace(/^\s*<\/think>\s*/, ''));
    }
  }
  return { text: text.replace(/^\s*(<think>[\s\S]*?)?<\/think>\s*/, ''), tokens };
}

export const ollama: Adapter = {
  async models(c, signal) {
    const reply = await request(`${baseUrl(c)}/api/tags`, { headers: headers(c), signal });
    const { models } = (await reply.json()) as { models: { name: string; size: number; remote_host?: string; details?: { parameter_size?: string } }[] };
    const found = await Promise.all(models.map(async (m): Promise<Model | null> => {
      const show = await request(`${baseUrl(c)}/api/show`, { method: 'POST', headers: headers(c), body: JSON.stringify({ model: m.name }), signal })
        .then((x) => x.json() as Promise<{ capabilities?: string[] }>).catch(() => ({ capabilities: undefined }));
      const can = show.capabilities;
      if (can && !can.includes('completion')) return null;
      return {
        id: m.name, name: m.name.replace(/:latest$/, ''), vision: can ? can.includes('vision') : null, bytes: m.size, free: true,
        cloud: Boolean(m.remote_host) || isCloudModel(m.name),
      };
    }));
    return found.filter((m) => m !== null);
  },

  async chat(c, r) {
    const known = stubborn.has(r.model);
    const first = await run(c, r, known);
    if (first && (first.text || known)) return first;
    stubborn.add(r.model);
    return (await run(c, r, true))!;
  },
};

export const isCloudModel = (name: string): boolean => /[:-]cloud$/.test(name);

/** Which models are in memory now, so the first slow reply can be explained. */
export async function loadedModels(c: Connection): Promise<string[]> {
  const reply = await request(`${baseUrl(c)}/api/ps`, { headers: headers(c), signal: AbortSignal.timeout(3000) });
  return ((await reply.json()) as { models: { name: string }[] }).models.map((m) => m.name);
}

/** Download a model. Only called after the student has agreed to the size shown. */
export async function pullModel(c: Connection, model: string, onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<void> {
  const reply = await request(`${baseUrl(c)}/api/pull`, { method: 'POST', headers: headers(c), body: JSON.stringify({ model }), signal });
  const parts = new Map<string, [number, number]>();
  for await (const line of lines(reply)) {
    const e = JSON.parse(line) as { error?: string; digest?: string; total?: number; completed?: number };
    if (e.error) throw fail('model', e.error);
    if (e.digest && e.total) {
      parts.set(e.digest, [e.completed ?? 0, e.total]);
      const all = [...parts.values()];
      onProgress(all.reduce((s, p) => s + p[0], 0), all.reduce((s, p) => s + p[1], 0));
    }
  }
}
