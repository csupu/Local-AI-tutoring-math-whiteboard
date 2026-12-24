/** The one door every AI request goes through. Privacy and spending rules are enforced here. */

import { connection, settings, type Connection, type EngineRef } from '../lib/settings';
import { edition } from '../lib/edition';
import { anthropic } from './anthropic';
import { baseUrl, card } from './catalog';
import { chatgpt } from './chatgpt';
import { isLocalUrl } from './http';
import { isCloudModel, ollama } from './ollama';
import { openai } from './openai';
import { ProviderError, type Adapter, type ChatRequest, type ChatResult, type Model } from './types';

export * from './types';

const ADAPTERS: Record<Connection['kind'], Adapter> = {
  ollama, chatgpt, anthropic, openai, gemini: openai, openrouter: openai, opencode: openai, custom: openai,
};

export const nameOf = (c: Connection): string => c.label || card(c.kind).name;

export function split(ref: EngineRef): { conn: Connection | undefined; model: string } {
  const at = ref.indexOf('/');
  return { conn: connection(ref.slice(0, at)), model: ref.slice(at + 1) };
}

/** Does this stay on the student's own computer? */
export function isLocal(c: Connection, model = ''): boolean {
  return (c.kind === 'ollama' || c.kind === 'custom') && isLocalUrl(baseUrl(c)) && !isCloudModel(model);
}

/** Could one more request cost money? */
export function costsMoney(c: Connection, model: string): boolean {
  if (c.kind === 'openrouter') return !/:free$|^openrouter\/free$/.test(model);
  if (c.kind === 'custom') return !isLocalUrl(baseUrl(c));
  return Boolean(card(c.kind).metered);
}

function guard(c: Connection, model: string) {
  if (settings().localOnly && !isLocal(c, model)) {
    throw new ProviderError('blocked', `"Keep everything on this computer" is on, so nothing was sent to ${nameOf(c)}.`);
  }
  if (c.kind === 'chatgpt' && edition() !== 'local') {
    throw new ProviderError('blocked', 'ChatGPT plans only connect in the downloaded app. On the website, use copy and paste.');
  }
  const url = c.kind === 'chatgpt' ? null : baseUrl(c);
  if (url && !/^https:\/\//i.test(url) && !isLocalUrl(url)) {
    throw new ProviderError('blocked', 'Addresses outside this computer must start with https:// so your work is not sent unprotected.');
  }
}

export async function listModels(c: Connection, signal?: AbortSignal): Promise<Model[]> {
  guard(c, '');
  const timer = AbortSignal.timeout(20_000);
  const all = signal ? AbortSignal.any([signal, timer]) : timer;
  try {
    return (await ADAPTERS[c.kind].models(c, all)).sort((a, b) => Number(b.free ?? false) - Number(a.free ?? false) || a.name.localeCompare(b.name));
  } catch (error) {
    throw tidy(error, timer, signal);
  }
}

function tidy(error: unknown, timer: AbortSignal, signal?: AbortSignal): Error {
  if (error instanceof ProviderError) return error;
  if (signal?.aborted) return new ProviderError('cancelled', 'Stopped.');
  if (timer.aborted) return new ProviderError('timeout', 'The model took too long to answer. Try again, or choose a smaller model.');
  return new ProviderError('network', 'The connection was interrupted.', String(error));
}

export async function chat(ref: EngineRef, request: Omit<ChatRequest, 'model'>): Promise<ChatResult> {
  const { conn, model } = split(ref);
  if (!conn) throw new ProviderError('model', 'Choose a model on the AI providers page first.');
  guard(conn, model);
  if (request.messages.some((m) => m.images?.length) && knownVision(conn, model) === false) {
    throw new ProviderError('no_vision', "That model can't read images. Choose one that supports images for handwriting.");
  }
  const timer = AbortSignal.timeout((conn.timeout ? conn.timeout * 1000 : 0) || request.timeoutMs || 180_000);
  const signal = request.signal ? AbortSignal.any([request.signal, timer]) : timer;
  const started = performance.now();
  try {
    const result = await ADAPTERS[conn.kind].chat(conn, { ...request, model, signal });
    if (!result.text.trim()) throw new ProviderError('empty', 'The model sent back an empty reply.');
    return { ...result, ms: performance.now() - started };
  } catch (error) {
    throw tidy(error, timer, request.signal);
  }
}

// ---------- model lists, remembered so every menu does not ask again ----------

const remembered = new Map<string, Promise<Model[]>>();
const vision = new Map<string, boolean | null>();

export function models(c: Connection, fresh = false): Promise<Model[]> {
  let found = fresh ? undefined : remembered.get(c.id);
  if (!found) {
    found = listModels(c).then((all) => {
      all.forEach((m) => vision.set(`${c.id}/${m.id}`, m.vision));
      return all;
    });
    found.catch(() => remembered.delete(c.id));
    remembered.set(c.id, found);
  }
  return found;
}

function knownVision(c: Connection, model: string): boolean | null {
  return c.kind === 'custom' && c.vision !== undefined ? c.vision : (vision.get(`${c.id}/${model}`) ?? null);
}
