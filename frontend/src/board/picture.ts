import type { Editor, TLShapeId } from 'tldraw';

const toDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result as string);
  r.onerror = () => reject(r.error ?? new Error('The picture could not be made.'));
  r.readAsDataURL(blob);
});

/** The selected part of the board, or the whole page, as a PNG. */
export async function selectionPicture(editor: Editor): Promise<string | undefined> {
  const chosen = editor.getSelectedShapeIds();
  const ids: TLShapeId[] = chosen.length ? chosen : [...editor.getCurrentPageShapeIds()];
  if (!ids.length) return undefined;
  const { blob, width, height } = await editor.toImage(ids, { format: 'png', background: true, padding: 24, darkMode: false, scale: 1 });
  if (Math.max(width, height) <= 1600) return toDataUrl(blob);
  const smaller = await editor.toImage(ids, { format: 'png', background: true, padding: 24, darkMode: false, scale: 1600 / Math.max(width, height) });
  return toDataUrl(smaller.blob);
}
