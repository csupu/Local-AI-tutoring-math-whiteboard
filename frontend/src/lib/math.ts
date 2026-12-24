/** Exact mathematics (SymPy). Runs in MathTutor's service, or inside the browser on the plain website. */

import { edition } from './edition';
import type { Problem, Status } from './types';

export interface Step {
  index: number;
  status: Status;
  note: string;
  mistake?: string;
}
export interface Check {
  overall: Status;
  first_error: number | null;
  steps: Step[];
}
export interface Worked {
  steps: { note: string; latex: string }[];
  answer: string;
}

interface Ops {
  check: [{ lines: string[] }, Check];
  solve: [{ latex: string }, Worked];
  sample: [{ expr: string; min: number; max: number; count?: number }, { points: [number, number | null][]; latex: string }];
  claims: [{ problem: string; claims: string[] }, { checked: number; wrong: string[] }];
  generate: [{ topic: string; difficulty: number; seed: number; choices?: boolean }, Problem];
  grade: [{ problem: Problem; answer: string }, { status: Status; note: string; mistake?: string }];
}

export class MathError extends Error {}

type Reply = { result?: unknown; error?: string };
let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, (r: Reply) => void>();

function inBrowser(op: string, payload: unknown): Promise<Reply> {
  if (!worker) {
    worker = new Worker(new URL('./math.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; reply: Reply }>) => {
      waiting.get(e.data.id)?.(e.data.reply);
      waiting.delete(e.data.id);
      if (!waiting.size) clearTimeout(alarm);
    };
    worker.onerror = () => stopWorker("The math engine couldn't start in this browser.");
  }
  const id = next++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    // The first question also downloads the engine, so it gets much longer.
    clearTimeout(alarm);
    alarm = window.setTimeout(() => stopWorker('That took too long to work out.'), id < 3 ? 120_000 : 15_000);
    worker!.postMessage({ id, op, payload });
  });
}

let alarm = 0;
function stopWorker(message: string) {
  worker?.terminate();
  worker = null;
  waiting.forEach((done) => done({ error: message }));
  waiting.clear();
  next = 0;
}

export async function math<K extends keyof Ops>(op: K, payload: Ops[K][0]): Promise<Ops[K][1]> {
  let reply: Reply;
  if (edition() === 'static') reply = await inBrowser(op, payload);
  else {
    const r = await fetch(`/api/math/${op}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => null);
    if (!r?.ok) throw new MathError(r?.status === 429 ? 'Too many checks at once. Please wait a moment.' : "The step checker isn't answering. Is MathTutor still running?");
    reply = (await r.json()) as Reply;
  }
  if (reply.error) throw new MathError(reply.error);
  return reply.result as Ops[K][1];
}
