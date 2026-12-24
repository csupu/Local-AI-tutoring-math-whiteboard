/** Reads the student's own writing off the whiteboard. Tutor drawings are never included. */

import { Box, createShapeId, getSnapshot, renderPlaintextFromRichText, type Editor, type TLDrawShape, type TLPageId, type TLShape, type TLShapeId, type TLTextShape } from 'tldraw';
import type { Line, Point, Stroke } from '../lib/types';
import { measure, type EquationShape } from './shapes';

export const isStudent = (s: TLShape): boolean => !s.meta.ai;
export const isWriting = (s: TLShape): boolean => isStudent(s) && ['draw', 'line', 'text', 'equation'].includes(s.type);

export interface Typed {
  shape: string;
  text: string;
  box: Line['box'];
}

export function readBoard(editor: Editor, page: TLPageId, only?: Set<string>): { strokes: Stroke[]; typed: Typed[] } {
  const strokes: Stroke[] = [];
  const typed: Typed[] = [];
  for (const id of editor.getPageShapeIds(page)) {
    const shape = editor.getShape(id)!;
    if (!isWriting(shape) || (only && !only.has(id))) continue;
    if (shape.type === 'text' || shape.type === 'equation') {
      const b = editor.getShapePageBounds(id);
      const text = shape.type === 'text' ? renderPlaintextFromRichText(editor, (shape as TLTextShape).props.richText) : (shape as unknown as EquationShape).props.latex;
      if (b && text.trim()) typed.push({ shape: id, text: text.trim(), box: { x: b.x, y: b.y, w: b.w, h: b.h } });
      continue;
    }
    const matrix = editor.getShapePageTransform(id);
    const local = shape.type === 'draw' ? (shape as TLDrawShape).props.segments.flatMap((s) => s.points) : editor.getShapeGeometry(id).vertices;
    const points = local.map((p): Point => {
      const q = matrix.applyToPoint(p);
      return [q.x, q.y];
    });
    if (points.length) strokes.push({ id, points });
  }
  return { strokes, typed };
}

export const saveOf = (editor: Editor) => getSnapshot(editor.store).document;

/** Put a typed step on the board under the last line, as part of the student's work. */
export function writeEquation(editor: Editor, latex: string, below?: Line['box']): TLShapeId {
  const id = createShapeId();
  const size = measure(latex, 28);
  const view = editor.getViewportPageBounds();
  const at = below ? { x: below.x, y: below.y + below.h + 22 } : { x: view.x + view.w * 0.12, y: view.y + 110 / editor.getZoomLevel() };
  editor.markHistoryStoppingPoint('typed step');
  editor.createShape({ id, type: 'equation', ...at, props: { latex, ...size, size: 28, ink: 'student' } });
  const box = Box.From({ ...at, ...size });
  if (!view.contains(box)) editor.centerOnPoint(box.center, { animation: { duration: 200 } });
  return id;
}

export function rewriteEquation(editor: Editor, id: string, latex: string) {
  editor.markHistoryStoppingPoint('edit step');
  editor.updateShape({ id: id as TLShapeId, type: 'equation', props: { latex, ...measure(latex, 28) } });
}
