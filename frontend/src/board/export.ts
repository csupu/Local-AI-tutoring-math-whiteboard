/** PNG, SVG and PDF files, made in the browser. */

import type { Editor, TLPageId } from 'tldraw';

export function download(name: string, data: Blob | string, type = 'application/json') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'mathtutor';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const shapesOn = (editor: Editor, page: TLPageId) => [...editor.getPageShapeIds(page)];

export async function exportBoard(editor: Editor, title: string, format: 'png' | 'svg' | 'pdf'): Promise<void> {
  const options = { background: true, padding: 32, scale: 2, darkMode: false };
  if (format !== 'pdf') {
    const ids = shapesOn(editor, editor.getCurrentPageId());
    if (!ids.length) throw new Error('This page is empty, so there is nothing to export.');
    const { blob } = await editor.toImage(ids, { ...options, format });
    return download(`${title}.${format}`, blob);
  }
  const start = editor.getCurrentPageId();
  const pictures: Picture[] = [];
  try {
    for (const page of editor.getPages()) {
      const ids = shapesOn(editor, page.id);
      if (!ids.length) continue;
      editor.setCurrentPage(page.id);
      const { blob, width, height } = await editor.toImage(ids, { ...options, format: 'jpeg', quality: 0.92 });
      const bitmap = await createImageBitmap(blob);
      pictures.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: bitmap.width, h: bitmap.height, pw: width, ph: height });
    }
  } finally {
    editor.setCurrentPage(start);
  }
  if (!pictures.length) throw new Error('Every page is empty, so there is nothing to export.');
  download(`${title}.pdf`, new Blob([pdf(pictures)], { type: 'application/pdf' }));
}

interface Picture {
  jpeg: Uint8Array;
  w: number;
  h: number;
  pw: number;
  ph: number;
}

/** A plain PDF with one picture per page, fitted to A4 in whichever direction suits it. */
export function pdf(pictures: Picture[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const add = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    parts.push(bytes);
    size += bytes.length;
  };
  const object = (n: number, body: () => void) => {
    offsets[n] = size;
    add(`${n} 0 obj\n`);
    body();
    add('\nendobj\n');
  };
  add('%PDF-1.4\n');
  object(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  object(2, () => add(`<< /Type /Pages /Count ${pictures.length} /Kids [${pictures.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`));
  pictures.forEach((p, i) => {
    const [W, H] = p.pw > p.ph ? [842, 595] : [595, 842];
    // 0.75 turns screen pixels into points; small boards are not blown up.
    const scale = Math.min((W - 48) / p.pw, (H - 48) / p.ph, 0.75);
    const w = p.pw * scale, h = p.ph * scale;
    const draw = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((W - w) / 2).toFixed(2)} ${(H - 24 - h).toFixed(2)} cm /P Do Q`;
    const n = 3 + i * 3;
    object(n, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${n + 1} 0 R /Resources << /XObject << /P ${n + 2} 0 R >> >> >>`));
    object(n + 1, () => add(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    object(n + 2, () => {
      add(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      add(p.jpeg);
      add('\nendstream');
    });
  });
  const table = size;
  add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`);
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
