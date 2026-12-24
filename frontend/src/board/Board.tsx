/** The whiteboard surface: tldraw with MathTutor's own paper, tools and margin marks. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DefaultColorStyle, DefaultDashStyle, DefaultFillStyle, DefaultFontStyle, DefaultSizeStyle, GeoShapeGeoStyle, Tldraw, track, useEditor, useKeyboardShortcuts, useNativeClipboardEvents, useValue,
  type Editor, type TLComponents, type TLDefaultColorStyle, type TLShape, type TLStoreSnapshot,
} from 'tldraw';
import 'tldraw/tldraw.css';
import drawFont from '@tldraw/assets/fonts/Shantell_Sans-Informal_Regular.woff2?url';
import monoFont from '@tldraw/assets/fonts/IBMPlexMono-Medium.woff2?url';
import serifFont from '@tldraw/assets/fonts/IBMPlexSerif-Medium.woff2?url';
import sansFont from '@tldraw/assets/fonts/IBMPlexSans-Medium.woff2?url';
import { getAssetUrls } from '@tldraw/assets/selfHosted';
import english from '@tldraw/assets/translations/en.json?url';
import { useSettings, type Settings } from '../lib/settings';
import { StatusMark, statusWord } from '../ui/kit';
import { useSystemDark } from '../ui/theme';
import { SHAPES } from './shapes';
import { useWorkspace, type Workspace } from './workspace';

export type Tool = 'select' | 'pencil' | 'pen' | 'highlighter' | 'eraser' | 'text' | 'rectangle' | 'ellipse' | 'triangle' | 'line' | 'arrow' | 'hand';
export interface Pens {
  tool: Tool;
  colour: TLDefaultColorStyle;
  opacity: number;
  /** Thickness for each tool, in board units. */
  width: Record<'pencil' | 'pen' | 'highlighter' | 'eraser' | 'shape', number>;
  text: number;
}

const STROKE = 3.5; // tldraw's medium stroke
const MARKER = 18; // tldraw's medium highlighter

export function usePens(): [Pens, (p: Partial<Pens>) => void] {
  const { ink } = useSettings();
  const [pens, set] = useState<Pens>(() => ({ tool: 'pen', colour: 'black', opacity: 1, width: { pencil: 2.5, pen: ink.width, highlighter: 24, eraser: 16, shape: 3.5 }, text: 24 }));
  return [pens, (p) => set((old) => ({ ...old, ...p }))];
}

function applyPens(editor: Editor, p: Pens) {
  const id = { select: 'select', pencil: 'draw', pen: 'draw', highlighter: 'highlight', eraser: 'eraser', text: 'text', rectangle: 'geo', ellipse: 'geo', triangle: 'geo', line: 'line', arrow: 'arrow', hand: 'hand' }[p.tool];
  editor.run(() => {
    editor.setStyleForNextShapes(DefaultColorStyle, p.tool === 'highlighter' && p.colour === 'black' ? 'yellow' : p.tool === 'pencil' && p.colour === 'black' ? 'grey' : p.colour);
    editor.setStyleForNextShapes(DefaultSizeStyle, 'm');
    editor.setStyleForNextShapes(DefaultFillStyle, 'none');
    editor.setStyleForNextShapes(DefaultDashStyle, 'solid');
    editor.setStyleForNextShapes(DefaultFontStyle, 'sans');
    editor.setOpacityForNextShapes(p.opacity);
    if (id === 'geo') editor.setStyleForNextShapes(GeoShapeGeoStyle, p.tool as 'rectangle' | 'ellipse' | 'triangle');
    editor.setCurrentTool(id);
  }, { history: 'ignore' });
  // The same number also decides how close a click must be to select something.
  (editor.options as { hitTestMargin: number }).hitTestMargin = p.tool === 'eraser' ? p.width.eraser / 2 : 8;
}

const scaleFor = (shape: TLShape, p: Pens): number | null => {
  if (shape.type === 'draw') return (p.tool === 'pencil' ? p.width.pencil : p.width.pen) / STROKE;
  if (shape.type === 'highlight') return p.width.highlighter / MARKER;
  if (shape.type === 'text') return p.text / 24;
  return shape.type === 'geo' || shape.type === 'line' || shape.type === 'arrow' ? p.width.shape / STROKE : null;
};

const TINTS: Record<Settings['paper']['tint'], { light: string; dark: string }> = {
  plain: { light: '#f7f9fc', dark: '#17231f' }, blue: { light: '#eaf2fd', dark: '#14202f' }, green: { light: '#ecf6ee', dark: '#14261b' },
  yellow: { light: '#fdf9e3', dark: '#26230f' }, grey: { light: '#eceef1', dark: '#1d1f22' },
};

function Paper() {
  const editor = useEditor();
  const { paper } = useSettings();
  const camera = useValue('camera', () => editor.getCamera(), [editor]);
  const dark = useValue('dark', () => editor.user.getIsDarkMode(), [editor]);
  const fill = TINTS[paper.tint][dark ? 'dark' : 'light'];
  const rule = dark ? '#2c4139' : '#c9d9ee';
  const strong = dark ? '#3a564b' : '#a9c1e2';
  // Skip lines that would be too close together to see.
  let cell = 24 * camera.z;
  while (cell < 11) cell *= 5;
  const at = `${camera.x * camera.z}px ${camera.y * camera.z}px`;
  const line = (angle: string, c: string) => `linear-gradient(${angle}, ${c} 1px, transparent 1px)`;
  const image = paper.kind === 'graph' ? [line('to right', strong), line('to bottom', strong), line('to right', rule), line('to bottom', rule)].join(',')
    : paper.kind === 'lined' ? line('to bottom', strong) : undefined;
  const size = paper.kind === 'graph' ? `${cell * 5}px ${cell * 5}px, ${cell * 5}px ${cell * 5}px, ${cell}px ${cell}px, ${cell}px ${cell}px` : `${cell * 2}px ${cell * 2}px`;
  return <div className="tl-background" style={{ backgroundColor: fill, backgroundImage: image, backgroundSize: size, backgroundPosition: at }} />;
}

const Current = createContext<{ workspace: Workspace; onPick: (id: string) => void; marks: boolean } | null>(null);

/** Ticks, crosses and question marks in the margin, the way a teacher marks a page. */
const Margin = track(function Margin() {
  const editor = useEditor();
  const { workspace, onPick, marks } = useContext(Current)!;
  useWorkspace(workspace);
  const zoom = editor.getZoomLevel();
  const view = editor.getViewportScreenBounds();
  return (
    <div className="margin">
      {workspace.lines.map((line, i) => {
        if (line.state === 'ready' && (!marks || !line.status || line.status === 'unsupported')) return null;
        const p = editor.pageToViewport({ x: line.box.x, y: line.box.y + line.box.h / 2 });
        if (p.x < -40 || p.x > view.w + 40 || p.y < -20 || p.y > view.h + 20) return null;
        const status = line.state === 'failed' ? 'unable' : (line.status ?? 'given');
        const word = line.state === 'reading' ? 'reading' : line.state === 'failed' ? "couldn't be read" : statusWord(status).toLowerCase();
        return (
          <button key={line.id} type="button" className={`margin-mark ${line.state}`} style={{ transform: `translate(${Math.max(4, p.x - 26 * Math.min(1, zoom) - 22)}px, ${p.y - 14}px)` }}
            aria-label={`Line ${i + 1}, ${word}`} title={line.state === 'failed' ? line.error : line.note?.replace(/\$/g, '') || `Line ${i + 1}, ${word}`}
            onPointerDown={(e) => e.stopPropagation()} onClick={() => onPick(line.id)}>
            {line.state === 'reading' ? <span className="reading-dot" /> : <StatusMark status={status} size={18} />}
          </button>
        );
      })}
    </div>
  );
});

const COMPONENTS: TLComponents = { Background: Paper, InFrontOfTheCanvas: Margin, Grid: null };

/** Undo, delete, copy and paste. tldraw leaves these out when its own toolbar is hidden. */
function Keys() {
  useKeyboardShortcuts();
  useNativeClipboardEvents();
  return null;
}
// Everything comes from this app's own files: tldraw otherwise asks its own server, and retries without end when offline. Its icons are never shown because its toolbar is hidden.
const blank = (names: object) => Object.fromEntries(Object.keys(names).map((i) => [i, 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>']));
const ASSETS = {
  fonts: Object.fromEntries(Object.keys(getAssetUrls().fonts).map((f) => [f, f.includes('_mono') ? monoFont : f.includes('_serif') ? serifFont : f.includes('_sans') ? sansFont : drawFont])), translations: { en: english },
  icons: blank(getAssetUrls().icons), embedIcons: blank(getAssetUrls().embedIcons),
};
const NO_TOOLS = { tools: () => ({}) };

interface Props {
  workspace: Workspace;
  board: unknown;
  pens: Pens;
  onPick: (lineId: string) => void;
  onReady: (editor: Editor) => void;
}

export default function Board({ workspace, board, pens, onPick, onReady }: Props) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const s = useSettings();
  const latest = useRef(pens);
  latest.current = pens;
  const systemDark = useSystemDark();
  const dark = s.theme === 'dark' || (s.theme === 'system' && systemDark);
  const context = useMemo(() => ({ workspace, onPick, marks: s.observe.mode !== 'silent' && s.tutorMode !== 'exam' }), [workspace, onPick, s.observe.mode, s.tutorMode]);

  useEffect(() => {
    if (editor) applyPens(editor, pens);
  }, [editor, pens]);
  useEffect(() => {
    editor?.user.updateUserPreferences({ colorScheme: dark ? 'dark' : 'light', locale: 'en' });
  }, [editor, dark]);
  useEffect(() => () => workspace.close(), [workspace]);

  // These must keep the same identity: tldraw builds a whole new editor whenever one changes.
  const visibility = useCallback((shape: TLShape) => (shape.meta.ai && !workspace.showTutor.get() ? 'hidden' : 'inherit'), [workspace]);
  const mount = useCallback((e: Editor) => {
    e.updateInstanceState({ isReadonly: workspace.readOnly });
    e.sideEffects.registerBeforeCreateHandler('shape', (shape, source) => {
      const scale = source === 'user' && !shape.meta.ai && !e.getShape(shape.id) && !pasting(e) ? scaleFor(shape, latest.current) : null;
      return scale ? ({ ...shape, props: { ...shape.props, scale } }) : shape;
    });
    // Stay with the chosen tool after each shape, so the toolbar is always right.
    e.updateInstanceState({ isToolLocked: true });
    workspace.attach(e);
    setEditor(e);
    onReady(e);
  }, [workspace, onReady]);

  return (
    <Current.Provider value={context}>
      <Tldraw hideUi snapshot={(board as TLStoreSnapshot | null) ?? undefined} shapeUtils={SHAPES} components={COMPONENTS} overrides={NO_TOOLS} assetUrls={ASSETS} getShapeVisibility={visibility} onMount={mount}>
        <Keys />
      </Tldraw>
    </Current.Provider>
  );
}

/** Pasted and imported shapes keep the size they came with. */
const pasting = (e: Editor): boolean => !['draw', 'highlight', 'geo', 'line', 'arrow', 'text'].includes(e.getCurrentToolId());
