/** The built-in reader: a small CoMER network (ink-on, Apache-2.0) run with ONNX Runtime. */

import * as ort from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

const BASE = 'https://raw.githubusercontent.com/kimseungdae/ink-on/2585994ee11fe2ed98065c555c4aae8ee9096209/public/models/comer/';
const CACHE = 'mathtutor-reader-v1';
const SOS = 1, EOS = 2, BEAMS = 3, LONGEST = 120;

ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

export type ToReader =
  | { id: number; type: 'load' }
  | { id: number; type: 'read'; pixels: Float32Array; padding: Uint8Array; w: number; h: number };
export type FromReader =
  | { id: number; type: 'progress'; done: number; total: number }
  | { id: number; type: 'done'; text?: string; confidence?: number; error?: string };

async function file(name: string, seen: (bytes: number) => void): Promise<ArrayBuffer> {
  const cache = await caches.open(CACHE).catch(() => null);
  const kept = await cache?.match(BASE + name);
  if (kept) return kept.arrayBuffer();
  const reply = await fetch(BASE + name);
  if (!reply.ok) throw new Error(`The reader couldn't be downloaded (${reply.status}).`);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = reply.body!.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    seen(value.length);
  }
  const bytes = await new Blob(chunks).arrayBuffer();
  await cache?.put(BASE + name, new Response(bytes)).catch(() => undefined);
  return bytes;
}

interface Reader {
  encoder: ort.InferenceSession;
  decoder: ort.InferenceSession;
  words: string[];
}
let loading: Promise<Reader> | null = null;

function reader(id: number): Promise<Reader> {
  loading ??= (async () => {
    let done = 0;
    const seen = (n: number) => postMessage({ id, type: 'progress', done: (done += n), total: 7_582_000 } satisfies FromReader);
    const [e, d, v] = await Promise.all([file('encoder_int8.onnx', seen), file('decoder_int8.onnx', seen), file('vocab.json', seen)]);
    const { word2idx } = JSON.parse(new TextDecoder().decode(v)) as { word2idx: Record<string, number> };
    const words: string[] = [];
    for (const [word, i] of Object.entries(word2idx)) words[i] = word;
    const options = { executionProviders: ['wasm'] };
    const encoder = await ort.InferenceSession.create(e, options);
    const decoder = await ort.InferenceSession.create(d, options);
    return { encoder, decoder, words };
  })();
  loading.catch(() => (loading = null));
  return loading;
}

function logProbs(data: Float32Array, size: number): Float64Array {
  const last = data.subarray(data.length - size);
  const top = last.reduce((a, b) => Math.max(a, b), -Infinity);
  const total = Math.log(last.reduce((s, x) => s + Math.exp(x - top), 0));
  return Float64Array.from(last, (x) => x - top - total);
}

async function read(id: number, m: Extract<ToReader, { type: 'read' }>): Promise<{ text: string; confidence: number }> {
  const { encoder, decoder, words } = await reader(id);
  const seen = await encoder.run({
    pixel_values: new ort.Tensor('float32', m.pixels, [1, 1, m.h, m.w]),
    pixel_mask: new ort.Tensor('bool', m.padding, [1, m.h, m.w]),
  });
  let beams = [{ score: 0, ids: [SOS], done: false }];
  for (let step = 0; step < LONGEST && beams.some((b) => !b.done); step += 1) {
    const next: typeof beams = [];
    for (const b of beams) {
      if (b.done) {
        next.push(b);
        continue;
      }
      const { logits } = await decoder.run({
        encoder_features: seen.encoder_features, encoder_mask: seen.encoder_mask,
        input_ids: new ort.Tensor('int64', BigInt64Array.from(b.ids, BigInt), [1, b.ids.length]),
      });
      const p = logProbs(logits.data as Float32Array, logits.dims[logits.dims.length - 1]);
      logits.dispose();
      const best = [...p.keys()].sort((x, y) => p[y] - p[x]).slice(0, BEAMS * 2);
      for (const i of best) next.push({ score: b.score + p[i], ids: i === EOS ? b.ids : [...b.ids, i], done: i === EOS });
    }
    beams = next.sort((a, b) => b.score / b.ids.length - a.score / a.ids.length).slice(0, BEAMS);
  }
  Object.values(seen).forEach((t) => t.dispose());
  const [best] = beams;
  return { text: best.ids.slice(1).map((i) => words[i]).join(' '), confidence: Math.exp(best.score / best.ids.length) };
}

// ONNX sessions can't be shared between overlapping runs.
let queue: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<ToReader>) => {
  const m = e.data;
  queue = queue.then(async () => {
    try {
      const out = m.type === 'load' ? (await reader(m.id), {}) : await read(m.id, m);
      postMessage({ id: m.id, type: 'done', ...out } satisfies FromReader);
    } catch (error) {
      postMessage({ id: m.id, type: 'done', error: error instanceof Error ? error.message : String(error) } satisfies FromReader);
    }
  });
};
