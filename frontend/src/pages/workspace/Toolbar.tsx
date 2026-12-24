import { useEffect, useRef } from 'react';
import type { Editor, TLDefaultColorStyle } from 'tldraw';
import type { Pens, Tool } from '../../board/Board';
import { update, useSettings } from '../../lib/settings';
import Icon, { type IconName } from '../../ui/Icon';
import { Button, IconButton, Menu, Range, Select } from '../../ui/kit';

const TOOLS: { tool: Tool; label: string; key: string; group: number }[] = [
  { tool: 'select', label: 'Select', key: 'v', group: 0 }, { tool: 'hand', label: 'Move around', key: 'h', group: 0 },
  { tool: 'pen', label: 'Pen', key: 'p', group: 1 }, { tool: 'pencil', label: 'Pencil', key: 'n', group: 1 },
  { tool: 'highlighter', label: 'Highlighter', key: 'm', group: 1 }, { tool: 'eraser', label: 'Eraser', key: 'e', group: 1 },
  { tool: 'text', label: 'Text', key: 't', group: 2 }, { tool: 'line', label: 'Line', key: 'l', group: 2 }, { tool: 'arrow', label: 'Arrow', key: 'a', group: 2 },
  { tool: 'rectangle', label: 'Rectangle', key: 'r', group: 2 }, { tool: 'ellipse', label: 'Ellipse', key: 'o', group: 2 }, { tool: 'triangle', label: 'Triangle', key: 'g', group: 2 },
];

const COLOURS: [TLDefaultColorStyle, string, string][] = [
  ['black', 'Ink', 'var(--ink)'], ['blue', 'Blue', '#4465e9'], ['red', 'Red', '#e03131'], ['green', 'Green', '#099268'], ['orange', 'Orange', '#e16919'],
  ['violet', 'Purple', '#ae3ec9'], ['light-blue', 'Sky', '#4ba1f1'], ['light-green', 'Lime', '#4cb05e'], ['light-red', 'Pink', '#f87777'], ['yellow', 'Yellow', '#f1ac4b'], ['grey', 'Gray', '#9fa8b2'],
];

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function Toolbar({ pens, setPens, editor }: { pens: Pens; setPens: (p: Partial<Pens>) => void; editor: Editor | null }) {
  const { paper } = useSettings();
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      // tldraw only knows Ctrl+Shift+Z.
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'y' && !typing(e.target)) {
        e.preventDefault();
        return void editor?.redo();
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('dialog[open]')) return;
      const hit = TOOLS.find((t) => t.key === e.key.toLowerCase());
      if (hit) setPens({ tool: hit.tool });
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [setPens, editor]);

  const kind = pens.tool === 'pencil' || pens.tool === 'highlighter' || pens.tool === 'eraser' || pens.tool === 'pen' ? pens.tool : 'shape';
  const limits = { pencil: [1, 8, 0.5], pen: [1, 14, 0.5], highlighter: [8, 60, 1], eraser: [4, 80, 1], shape: [1, 14, 0.5] }[kind];
  const setWidth = (v: number) => setPens({ width: { ...pens.width, [kind]: v } });

  return (
    <div className="toolbar" role="toolbar" aria-label="Drawing tools">
      {[0, 1, 2].map((g) => (
        <div className="tool-group" key={g}>
          {TOOLS.filter((t) => t.group === g).map((t) => (
            <IconButton key={t.tool} icon={t.tool as IconName} label={`${t.label} (${t.key.toUpperCase()})`} on={pens.tool === t.tool} onClick={() => setPens({ tool: t.tool })} />
          ))}
        </div>
      ))}
      <div className="tool-group">
        <Menu icon="gear" label="Size, color and paper">
          <div className="tool-options" onClick={(e) => e.stopPropagation()}>
            {pens.tool === 'text'
              ? <Range label="Text size" value={pens.text} min={14} max={72} step={2} onChange={(text) => setPens({ text })} />
              : <Range label={kind === 'eraser' ? 'Eraser size' : 'Thickness'} value={pens.width[kind]} min={limits[0]} max={limits[1]} step={limits[2]} onChange={setWidth} />}
            {kind !== 'eraser' && <span className="swatch-line" style={{ height: Math.min(40, pens.width[kind]), background: COLOURS.find((c) => c[0] === pens.colour)?.[2], opacity: pens.opacity }} />}
            <div className="swatches" role="group" aria-label="Color">
              {COLOURS.map(([id, name, css]) => (
                <button key={id} type="button" aria-label={name} title={name} aria-pressed={pens.colour === id} className={pens.colour === id ? 'on' : ''} style={{ background: css }} onClick={() => setPens({ colour: id })} />
              ))}
            </div>
            <Range label="Opacity" value={Math.round(pens.opacity * 100)} min={10} max={100} step={5} unit="%" onChange={(v) => setPens({ opacity: v / 100 })} />
            <Select label="Paper" value={paper.kind} options={[['graph', 'Graph'], ['lined', 'Lined'], ['blank', 'Blank']]} onChange={(k) => update({ paper: { ...paper, kind: k } })} />
            <Select label="Paper color" value={paper.tint} options={[['plain', 'Plain'], ['blue', 'Blue'], ['green', 'Green'], ['yellow', 'Yellow'], ['grey', 'Gray']]} onChange={(tint) => update({ paper: { ...paper, tint } })} />
          </div>
        </Menu>
        <IconButton icon="undo" label="Undo (Ctrl+Z)" onClick={() => editor?.undo()} />
        <IconButton icon="redo" label="Redo (Ctrl+Y)" onClick={() => editor?.redo()} />
        <IconButton icon="image" label="Add an image" onClick={() => file.current?.click()} />
        <input ref={file} type="file" accept="image/*" hidden multiple onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (editor && files.length) {
            void editor.putExternalContent({ type: 'files', files, point: editor.getViewportPageBounds().center, ignoreParent: false });
            setPens({ tool: 'select' });
          }
        }} />
      </div>
    </div>
  );
}

export function BoardFooter({ editor, onKeyboard, keyboard }: { editor: Editor | null; onKeyboard: () => void; keyboard: boolean }) {
  if (!editor) return null;
  const pages = editor.getPages();
  const at = pages.findIndex((p) => p.id === editor.getCurrentPageId());
  return (
    <div className="board-footer">
      <div className="cluster">
        <IconButton icon="left" label="Previous page" disabled={at === 0} onClick={() => editor.setCurrentPage(pages[at - 1])} />
        <span>Page {at + 1} of {pages.length}</span>
        <IconButton icon="right" label="Next page" disabled={at === pages.length - 1} onClick={() => editor.setCurrentPage(pages[at + 1])} />
        <IconButton icon="plus" label="Add a page" onClick={() => {
          editor.markHistoryStoppingPoint('page');
          editor.createPage({ name: `Page ${pages.length + 1}` });
          editor.setCurrentPage(editor.getPages()[editor.getPages().length - 1]);
        }} />
      </div>
      <div className="cluster">
        <IconButton icon="minus" label="Zoom out" onClick={() => editor.zoomOut()} />
        <Button kind="quiet" title="Back to full size" onClick={() => editor.resetZoom()}>{Math.round(editor.getZoomLevel() * 100)}%</Button>
        <IconButton icon="plus" label="Zoom in" onClick={() => editor.zoomIn()} />
        <IconButton icon="fit" label="Show everything" onClick={() => editor.zoomToFit({ animation: { duration: 200 } })} />
      </div>
      <button type="button" className={`cluster type-step ${keyboard ? 'on' : ''}`} aria-pressed={keyboard} onClick={onKeyboard}><Icon name="keyboard" size={18} /> Type a step</button>
    </div>
  );
}
