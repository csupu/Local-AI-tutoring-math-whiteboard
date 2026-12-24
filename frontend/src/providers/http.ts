/** Shared request handling: clear errors, and line-by-line reading of streamed replies. */

import { ProviderError, type Trouble } from './types';

const MESSAGES: Partial<Record<Trouble, string>> = {
  auth: "The key or sign-in wasn't accepted. Check it on the AI providers page.",
  rate_limit: 'This service is asking you to slow down. Wait a minute, or use another provider.',
  quota: 'This account has no usage left for now. Use another provider, or check your plan with the service.',
  model: "That model isn't available on this account.",
  no_vision: "That model can't read images. Choose one that supports images for handwriting.",
  server: 'The service had a problem. Try again in a moment.',
  blocked: "The service declined to answer this request.",
};

export function fail(kind: Trouble, detail = ''): ProviderError {
  return new ProviderError(kind, MESSAGES[kind] ?? detail, detail);
}

function classify(status: number, detail: string): Trouble {
  if (status === 402 || /insufficient_quota|credit balance|quota.*exceeded.*billing|out of credits/i.test(detail)) return 'quota';
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403 || /api key not valid|invalid.*api.?key/i.test(detail)) return 'auth';
  if (/image|vision|multimodal/i.test(detail) && status >= 400 && status < 500) return 'no_vision';
  if (status === 404 || /model.*(not found|does not exist|not supported)/i.test(detail)) return 'model';
  return 'server';
}

export async function request(url: string, init: RequestInit): Promise<Response> {
  let reply: Response;
  try {
    // Never follow a redirect with a key attached, and never send cookies.
    reply = await fetch(url, { credentials: 'omit', redirect: 'error', ...init });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    const local = isLocalUrl(url);
    throw new ProviderError(
      'network',
      local ? "Nothing answered at that address. Is the program running on this computer?" : "Couldn't reach the service. Check your internet connection.",
      String(error),
    );
  }
  if (!reply.ok) {
    const detail = (await reply.text().catch(() => '')).slice(0, 600);
    throw fail(classify(reply.status, detail), `${reply.status} ${detail}`);
  }
  return reply;
}

export async function* lines(reply: Response): AsyncGenerator<string> {
  const reader = reply.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const parts = (rest + value).split('\n');
      rest = parts.pop()!;
      for (const part of parts) if (part.trim()) yield part.trim();
    }
    if (rest.trim()) yield rest.trim();
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

/** The JSON objects in a server-sent event stream. */
export async function* events(reply: Response): AsyncGenerator<Record<string, unknown>> {
  for await (const line of lines(reply)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '[DONE]') return;
    try {
      yield JSON.parse(data) as Record<string, unknown>;
    } catch {
      /* keep-alive or comment */
    }
  }
}

export function isLocalUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url, typeof location === 'undefined' ? 'http://localhost' : location.href);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

export const base64 = (dataUrl: string): string => dataUrl.slice(dataUrl.indexOf(',') + 1);
export const mime = (dataUrl: string): string => /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? 'image/png';
