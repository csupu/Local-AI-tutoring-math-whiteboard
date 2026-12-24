import { useCallback, useEffect, useRef, useState, type PointerEvent as Press } from 'react';
import { useValue, type Editor } from 'tldraw';
import Board, { usePens } from '../../board/Board';
import { exportBoard } from '../../board/export';
import { openSession, useWorkspace, type Workspace } from '../../board/workspace';
import { update, useSettings } from '../../lib/settings';
import { DEMO, UNTITLED } from '../../lib/data';
import { setMeta } from '../../lib/store';
import { split } from '../../providers';
import { useReader, loadReader } from '../../recognition/comer';
import { BUILT_IN, engineName, isLocalEngine } from '../../recognition/engines';
import { wake } from '../../recognition/manager';
import { EngineSelect } from '../../ui/EngineSelect';
import Icon from '../../ui/Icon';
import { Button, Dialog, IconButton, Menu, Notice, Select, Range, Toggle } from '../../ui/kit';
import MathInput from '../../ui/MathInput';
import MathText from '../../ui/MathText';
import { OBSERVE } from '../../tutor/modes';
import Handoff from './Handoff';
import Inspector from './Inspector';
import ReadPicture, { picturesOn } from './ReadPicture';
import Steps from './Steps';
import { BoardFooter } from './Toolbar';
import Toolbar from './Toolbar';
import TutorPanel from './TutorPanel';

export default function WorkspacePage({ id }: { id: string }) {
  const [open, setOpen] = useState<{ workspace: Workspace; board: unknown } | null | 'missing'>(null);
  useEffect(() => {
    let gone = false;
    let release = () => {};
    setOpen(null);
    void openSession(id).then((r) => {
      if (gone) return r?.release();
      if (r) {
        release = r.release;
        void setMeta('last-session', id);
      }
      setOpen(r ?? 'missing');
    });
    return () => {
      gone = true;
      release();
    };
  }, [id]);
  if (open === 'missing') return <main className="page"><h1>This session isn't here</h1><p>It may have been deleted, or saved in another browser.</p><a className="button main" href="#/sessions">See all sessions</a></main>;
  return open ? <Studio key={id} w={open.workspace} board={open.board} /> : <main className="loading">Opening your whiteboard…</main>;
}

const SAVE = { saved: 'Saved', saving: 'Saving…', failed: "Couldn't save. Trying again", elsewhere: 'View only' };

function Studio({ w, board }: { w: Workspace; board: unknown }) {
  useWorkspace(w);
  const s = useSettings();
  const [pens, setPens] = usePens();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [tab, setTab] = useState<'tutor' | 'steps'>(w.session.topic === DEMO ? 'tutor' : 'steps');
  const [picked, setPicked] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'inspect' | 'handoff' | 'picture' | 'watch' | null>(null);
  const [bare, setBare] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const reader = useReader();
  const problem = w.session.problems[w.session.problems.length - 1];

  // Redraw the footer and selection buttons when tldraw's own state changes.
  useValue('board state', () => editor && [editor.getCurrentPageId(), editor.getZoomLevel(), editor.getPages().length, editor.getSelectedShapeIds().length], [editor]);
  const selected = editor?.getSelectedShapeIds().length ?? 0;

  useEffect(() => {
    const uses = [s.recognition.primary, ...s.recognition.backups];
    if ((uses.includes(BUILT_IN) || (s.recognition.primary && s.recognition.crossCheck)) && reader.state === 'off') void loadReader().catch(() => undefined);
  }, [s.recognition, reader.state]);
  // A different reader or a repaired connection deserves another try at lines that failed.
  // On a phone the panel covers the board, so start with the board.
  useEffect(() => {
    if (window.innerWidth <= 760) update((x) => ({ panel: { ...x.panel, open: false } }));
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    wake();
    void w.read('failed');
  }, [w, s.recognition, s.connections, s.localOnly]);

  const pick = useCallback((id: string | null) => {
    setPicked(id);
    if (id) {
      setTab('steps');
      update((x) => ({ panel: { ...x.panel, open: true } }));
      setBare(false);
    }
  }, []);

  const failed = w.lines.filter((l) => l.state === 'failed').length;
  const engine = s.recognition.primary;
  const status = w.reading ? 'Reading…' : !engine ? 'No reader chosen' : !s.observe.on || s.observe.mode === 'manual' ? 'Reads when you ask'
    : engine === BUILT_IN && reader.state === 'loading' ? `Getting the reader, ${Math.round((100 * reader.done) / Math.max(1, reader.total))}%`
      : failed ? `${failed} ${failed === 1 ? 'line' : 'lines'} not read` : 'Reading as you write';
  const save = async (format: 'png' | 'svg' | 'pdf') => {
    try {
      await exportBoard(editor!, w.session.title, format);
    } catch (e) {
      w.say((e as Error).message);
    }
  };
  const panel = s.panel.open && !bare;

  const resize = (e: Press<HTMLDivElement>) => {
    const from = e.clientX, start = s.panel.width;
    const move = (m: PointerEvent) => update({ panel: { open: true, width: Math.max(300, Math.min(window.innerWidth * 0.6, start + from - m.clientX)) } });
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };

  return (
    <div className={`studio ${bare ? 'bare' : ''}`}>
      {!bare && (
        <header className="studio-top">
          <a className="icon-button" href="#/home" aria-label="Home" title="Home"><Icon name="home" /></a>
          <input className="title" aria-label="Session title" value={w.session.title} onChange={(e) => w.set({ title: e.target.value })} onBlur={(e) => !e.target.value.trim() && w.set({ title: UNTITLED })} />
          <span className={`save ${w.save}`} role="status">{SAVE[w.save]}</span>
          <span className="spacer" />
          <button type="button" className={`status-button ${failed || !engine ? 'warn' : ''}`} onClick={() => setDialog('watch')} title="Reading and marking settings">
            {w.reading ? <span className="reading-dot" /> : <Icon name="scan" size={18} />}<span className="wide-only">{status}</span>
          </button>
          <span className="tutor-choice wide-only">
            <EngineSelect bare label="Tutor model" use="tutoring" value={s.tutor} none="Tutor: checker only" onChange={(tutor) => update({ tutor })} />
            <Connection engine={s.tutor} />
          </span>
          {(!s.observe.on || s.observe.mode === 'manual' || failed > 0) && <Button icon="scan" onClick={() => void w.read('failed')}>Read my work</Button>}
          <Menu icon="more" label="More">
            <button type="button" onClick={() => setDialog('inspect')}><Icon name="eye" /> How it was read</button>
            <button type="button" onClick={() => setDialog('handoff')}><Icon name="copy" /> Use another AI by copy and paste</button>
            <button type="button" onClick={() => w.toggleTutor()}><Icon name="edit" /> {w.showTutor.get() ? 'Hide' : 'Show'} tutor drawings</button>
            <button type="button" onClick={() => w.eraseDemo()}><Icon name="trash" /> Remove tutor drawings</button>
            <button type="button" onClick={() => void save('png')}><Icon name="download" /> Save this page as PNG</button>
            <button type="button" onClick={() => void save('svg')}><Icon name="download" /> Save this page as SVG</button>
            <button type="button" onClick={() => void save('pdf')}><Icon name="download" /> Save all pages as PDF</button>
          </Menu>
          <IconButton icon="fit" label="Hide everything but the board" onClick={() => setBare(true)} />
          <IconButton icon="panel" label={s.panel.open ? 'Hide the tutor panel' : 'Show the tutor panel'} on={s.panel.open} onClick={() => update({ panel: { ...s.panel, open: !s.panel.open } })} />
        </header>
      )}
      <div className="studio-body">
        {!bare && <Toolbar pens={pens} setPens={setPens} editor={editor} />}
        <div className="board">
          <Board workspace={w} board={board} pens={pens} onPick={pick} onReady={setEditor} />
          {w.readOnly && <Notice kind="warn">This session is open in another tab, so you can look but not change it here. Close the other tab and reload to edit.</Notice>}
          {w.notice && <Notice>{w.notice}</Notice>}
          {problem && !bare && <div className="problem-card"><MathText text={`${problem.prompt} $${problem.latex}$`} /></div>}
          {selected > 0 && !w.readOnly && (
            <div className="selection-bar">
              {picturesOn(w).length > 0
                ? <Button icon="scan" onClick={() => setDialog('picture')}>Read this picture</Button>
                : <Button icon="scan" onClick={() => void w.read('selected')}>Read selection</Button>}
              <Button icon="help" onClick={() => (setTab('tutor'), update({ panel: { ...s.panel, open: true } }), void w.ask('Help me with the part I selected'))}>Ask about this</Button>
              <IconButton icon="trash" label="Delete selection" onClick={() => editor!.deleteShapes(editor!.getSelectedShapeIds())} />
            </div>
          )}
          {bare && <div className="bare-exit"><Button icon="close" onClick={() => setBare(false)}>Show tools</Button></div>}
          {typing !== null && !bare && (
            <div className="keyboard">
              <MathInput autoFocus label="Type a step, for example 3x + 5 = 20" action="Add to board" value={typing} onChange={setTyping} onSubmit={() => (w.type(typing), setTyping(''))} />
            </div>
          )}
          {!bare && <BoardFooter editor={editor} keyboard={typing !== null} onKeyboard={() => setTyping(typing === null ? '' : null)} />}
        </div>
        {panel && (
          <>
            <div className="divider" role="separator" aria-label="Resize the panel" aria-orientation="vertical" onPointerDown={resize} />
            <aside className="side" style={{ width: s.panel.width }}>
              <div className="tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'steps'} onClick={() => setTab('steps')}>My steps</button>
                <button type="button" role="tab" aria-selected={tab === 'tutor'} onClick={() => setTab('tutor')}>Tutor</button>
                <IconButton icon="close" label="Close panel" className="narrow-only" onClick={() => update({ panel: { ...s.panel, open: false } })} />
              </div>
              {tab === 'steps' ? <Steps w={w} picked={picked} onPick={pick} onInspect={() => setDialog('inspect')} /> : <TutorPanel w={w} onHandoff={() => setDialog('handoff')} />}
            </aside>
          </>
        )}
      </div>
      {dialog === 'inspect' && <Inspector onClose={() => setDialog(null)} />}
      {dialog === 'handoff' && <Handoff w={w} onClose={() => setDialog(null)} />}
      {dialog === 'picture' && <ReadPicture w={w} onClose={() => setDialog(null)} />}
      {dialog === 'watch' && <Watch onClose={() => setDialog(null)} />}
    </div>
  );
}

/** Where the chosen tutor runs, and whether the last real test worked. */
function Connection({ engine }: { engine: string }) {
  if (!engine) return null;
  const { conn } = split(engine);
  const ok = conn?.tested?.ok;
  return <span className={`dot ${ok ? 'good' : ok === false ? 'bad' : ''}`} role="img" aria-label={ok ? 'Connected at the last test' : 'Not tested'} title={`${isLocalEngine(engine) ? 'On this computer' : 'Cloud'}. ${conn?.tested ? conn.tested.note : 'Not tested yet.'}`} />;
}

function Watch({ onClose }: { onClose: () => void }) {
  const { observe, recognition, tutor } = useSettings();
  const set = (p: Partial<typeof observe>) => update({ observe: { ...observe, ...p } });
  return (
    <Dialog title="Reading and marking" onClose={onClose}>
      <Toggle label="Read my writing as I go" value={observe.on} onChange={(on) => set({ on })} />
      <Select label="While I work" value={observe.mode} options={Object.entries(OBSERVE).map(([k, v]) => [k as typeof observe.mode, v.label] as const)} hint={OBSERVE[observe.mode].about} onChange={(mode) => set({ mode })} />
      <Range label="Wait after I stop writing" value={observe.delay / 1000} min={0.5} max={6} step={0.5} unit=" s" onChange={(v) => set({ delay: v * 1000 })} />
      {(observe.mode === 'guided' || observe.mode === 'continuous') && <Range label="Speak up at most every" value={observe.pause} min={20} max={600} step={10} unit=" s" onChange={(pause) => set({ pause })} />}
      <EngineSelect label="Handwriting reader" use="handwriting" value={recognition.primary} none="None, I type my steps" onChange={(primary) => update({ recognition: { ...recognition, primary } })} />
      <EngineSelect label="Tutor" use="tutoring" value={tutor} none="MathTutor's checker only" onChange={(t) => update({ tutor: t })} />
      {recognition.primary && <p className="hint">Using {engineName(recognition.primary)}. <a href="#/settings/handwriting">More handwriting settings</a></p>}
    </Dialog>
  );
}
