/** Writes frontend/public/licenses.txt: the full notices of everything MathTutor ships or loads. Run after changing dependencies. */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'frontend/node_modules');
const isNotice = (f) => /^(licen[cs]e|copying|notice|ofl)/i.test(f);
const out = [];

const seen = new Set();
const visit = (name, from) => {
  let at = from;
  while (!existsSync(join(at, 'node_modules', name, 'package.json'))) {
    if (dirname(at) === at) return; // an optional package that is not installed
    at = dirname(at);
  }
  const folder = join(at, 'node_modules', name);
  if (seen.has(folder)) return;
  seen.add(folder);
  const info = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const texts = readdirSync(folder).filter(isNotice).map((f) => readFileSync(join(folder, f), 'utf8').trim());
  out.push({ name: `${name} ${info.version}`, license: info.license ?? 'see text', texts });
  Object.keys(info.dependencies ?? {}).forEach((d) => visit(d, folder));
};
Object.keys(JSON.parse(readFileSync(join(root, 'frontend/package.json'), 'utf8')).dependencies).forEach((d) => visit(d, join(root, 'frontend')));

const lib = join(root, 'backend/.venv/Lib/site-packages');
const DEV = /^(pytest|pluggy|iniconfig|pyinstaller|altgraph|pefile|pywin32|packaging|setuptools|pygments)/i;
for (const f of readdirSync(lib).filter((d) => d.endsWith('.dist-info') && !DEV.test(d)).sort()) {
  const meta = readFileSync(join(lib, f, 'METADATA'), 'utf8').split(/\r?\n\r?\n/)[0];
  const field = (k) => meta.match(new RegExp(`^${k}: (.+)$`, 'm'))?.[1];
  const texts = readdirSync(join(lib, f), { recursive: true }).map(String).filter((p) => isNotice(p.split(/[\\/]/).pop())).map((p) => { try { return readFileSync(join(lib, f, p), 'utf8').trim(); } catch { return ''; } });
  out.push({ name: `${field('Name')} ${field('Version')}`, license: field('License-Expression') ?? field('License')?.slice(0, 60) ?? 'see text', texts });
}
const extra = join(root, 'packaging/notices');
if (existsSync(extra)) for (const f of readdirSync(extra).sort()) out.push({ name: f.replace(/\.txt$/, ''), license: 'see text', texts: [readFileSync(join(extra, f), 'utf8').trim()] });

const line = '='.repeat(78);
writeFileSync(join(root, 'frontend/public/licenses.txt'),
  `MathTutor uses the software below. Each part keeps its own license.\n\n${out.map((o) => `${line}\n${o.name} (${o.license})\n${line}\n\n${[...new Set(o.texts.filter(Boolean))].join('\n\n') || 'No license text is included in this package. See its project page.'}\n`).join('\n')}`);
console.log(`${out.length} notices, ${out.filter((o) => !o.texts.filter(Boolean).length).map((o) => o.name).join(', ') || 'none'} without text`);
