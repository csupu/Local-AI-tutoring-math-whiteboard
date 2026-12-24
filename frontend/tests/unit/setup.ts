import 'fake-indexeddb/auto';

const kept = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k),
  clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; },
};
