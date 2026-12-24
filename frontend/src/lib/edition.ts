/** Which MathTutor this is: the downloaded app, a website with accounts, or a plain website. */

export type Edition = 'local' | 'hosted' | 'static';

let found: Promise<Edition> | null = null;
let known: Edition = 'static';

export function detectEdition(): Promise<Edition> {
  found ??= fetch('/api/info', { signal: AbortSignal.timeout(4000) })
    .then(async (r) => {
      const info = (await r.json()) as { app?: string; edition?: Edition };
      return r.ok && info.app === 'mathtutor' && info.edition ? info.edition : 'static';
    })
    .catch((): Edition => 'static')
    .then((e) => (known = e));
  return found;
}

export const edition = (): Edition => known;

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const reply = await fetch(path, {
    ...rest,
    ...(json === undefined ? {} : { method: rest.method ?? 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) }),
  });
  const body: unknown = await reply.json().catch(() => null);
  if (!reply.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === 'string' ? detail : `MathTutor's service answered with an error (${reply.status}).`);
  }
  return body as T;
}

export interface SystemReport {
  os: string;
  cpu: string;
  threads: number;
  memory: number;
  gpus: { name: string; memory: number; free: number }[];
  disk_free: number;
  data_dir: string;
  ollama: { installed: boolean; running: boolean; version: string | null };
}

export const system = () => api<SystemReport>('/api/system');

export const gb = (bytes: number): string => `${(bytes / 2 ** 30).toFixed(bytes < 10 * 2 ** 30 ? 1 : 0)} GB`;
