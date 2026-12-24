/** Loads Python and SymPy in a background thread, only on the website edition. */

const BASE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';
const files = import.meta.glob<string>('../../../backend/mathcore/*.py', { query: '?raw', import: 'default', eager: true });

interface Pyodide {
  loadPackage(name: string): Promise<unknown>;
  FS: { mkdirTree(p: string): void; writeFile(p: string, t: string): void };
  runPython(code: string): unknown;
  globals: { get(this: void, name: string): (op: string, payload: string) => string };
}

const ready = (async () => {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- a plain function exported by Pyodide
  const { loadPyodide } = (await import(/* @vite-ignore */ `${BASE}pyodide.mjs`)) as { loadPyodide(o: object): Promise<Pyodide> };
  const py = await loadPyodide({ indexURL: BASE });
  await py.loadPackage('sympy');
  py.FS.mkdirTree('/app/mathcore');
  for (const [path, text] of Object.entries(files)) py.FS.writeFile(`/app/mathcore/${path.split('/').pop()}`, text);
  py.runPython(`
import sys, json
sys.path.insert(0, "/app")
from mathcore import call
def handle(op, payload):
    return json.dumps(call(op, json.loads(payload)))
`);
  return py.globals.get('handle');
})();

self.onmessage = async (e: MessageEvent<{ id: number; op: string; payload: unknown }>) => {
  const { id, op, payload } = e.data;
  try {
    const handle = await ready;
    postMessage({ id, reply: JSON.parse(handle(op, JSON.stringify(payload))) as unknown });
  } catch (error) {
    postMessage({ id, reply: { error: `The math engine couldn't load. Check your internet connection. (${String(error).slice(0, 120)})` } });
  }
};
