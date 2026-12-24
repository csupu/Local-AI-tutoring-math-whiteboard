/** One open session: watches the board, reads it, checks it, talks to the tutor and saves everything. */

import { atom, type Editor, type TLPageId, type TLShapeId } from 'tldraw';
import { useSyncExternalStore } from 'react';
import { DEMO } from '../lib/data';
import { settings, type TutorMode } from '../lib/settings';
import { get, put, uid } from '../lib/store';
import type { Activity, Chat, Line, Problem, Session } from '../lib/types';
import { costsMoney, ProviderError, split } from '../providers';
import { apply, isTyped, readRows, reconcile, type Outcome } from '../recognition/manager';
import { blocks, checkPage, inOrder } from '../tutor/blocks';
import { drawDemo, removeDemo } from './draw';
import { ask, hintLevel } from '../tutor/tutor';
import type { DemoItem } from '../tutor/demo';
import { BY_CHECKER, offlineReply, solution, type Work } from '../tutor/offline';
import { isWriting, readBoard, rewriteEquation, saveOf, writeEquation } from './ink';

export type SaveState = 'saved' | 'saving' | 'failed' | 'elsewhere';

export class Workspace {
  editor: Editor | null = null;
  save: SaveState = 'saved';
  reading = false;
  /** Text arriving from the model right now, or null. */
  typing: string | null = null;
  notice = '';
  /** A tldraw signal, so the board redraws when it changes. */
  readonly showTutor = atom('show tutor drawings', true);
  private listeners = new Set<() => void>();
  private snapshot = 0;
  private boardDirty = false;
  private timers: Record<string, number> = {};
  private stops: (() => void)[] = [];
  private inflight = new Map<string, { hash: string; stop: AbortController }>();
  private talk: AbortController | null = null;
  private lastNudge = Date.now();
  private lastActive = Date.now();
  private checks = 0;

  constructor(public session: Session, readonly readOnly = false) {
    if (readOnly) this.save = 'elsewhere';
    // Readings interrupted by closing the page start again.
    session.lines = session.lines.map((l) => (l.state === 'reading' && l.corrected ? { ...l, state: 'ready' } : l));
  }

  // ---------- state ----------

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  };
  version = () => this.snapshot;
  private emit() {
    this.snapshot += 1;
    this.listeners.forEach((f) => f());
  }
  private later(name: string, ms: number, f: () => void) {
    clearTimeout(this.timers[name]);
    this.timers[name] = window.setTimeout(f, ms);
  }

  set(patch: Partial<Session>) {
    this.session = { ...this.session, ...patch, updated: Date.now() };
    this.saveSoon();
    this.emit();
  }
  private saveSoon() {
    if (this.readOnly) return;
    if (this.save !== 'saving') {
      this.save = 'saving';
      this.emit();
    }
    this.later('save', 700, () => void this.flush());
  }

  async flush() {
    if (this.readOnly) return;
    clearTimeout(this.timers.save);
    try {
      if (this.boardDirty && this.editor) {
        const board = saveOf(this.editor);
        this.boardDirty = false;
        await put('board', this.session.id, board);
      }
      await put('session', this.session.id, this.session);
      this.save = 'saved';
    } catch {
      this.boardDirty = true;
      this.save = 'failed';
      this.later('save', 5000, () => void this.flush());
    }
    this.emit();
  }

  // ---------- board ----------

  attach(editor: Editor) {
    this.editor = editor;
    this.stops.push(
      editor.store.listen(({ changes }) => {
        this.boardDirty = true;
        this.lastActive = Date.now();
        this.saveSoon();
        const touched = [...Object.values(changes.added), ...Object.values(changes.updated).map(([, after]) => after), ...Object.values(changes.removed)];
        if (touched.some((r) => (r.typeName === 'shape' && isWriting(r)) || r.typeName === 'page')) this.inkChanged();
      }, { scope: 'document' }),
    );
    const leave = () => void (document.visibilityState === 'hidden' && this.flush());
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('pagehide', leave);
    const clock = window.setInterval(() => {
      // Only time spent actually working counts as learning time.
      if (document.visibilityState === 'visible' && Date.now() - this.lastActive < 60_000) {
        this.session = { ...this.session, seconds: this.session.seconds + 10 };
      }
      this.nudge();
    }, 10_000);
    this.stops.push(() => {
      document.removeEventListener('visibilitychange', leave);
      window.removeEventListener('pagehide', leave);
      clearInterval(clock);
    });
    if (this.readOnly) return;
    const { starter } = this.session;
    if (starter) {
      this.set({ starter: undefined });
      starter.forEach((latex) => {
        const shapes = editor.getCurrentPageShapesSorted();
        const last = shapes.length ? editor.getShapePageBounds(shapes[shapes.length - 1]) : undefined;
        writeEquation(editor, latex, last);
      });
      editor.clearHistory();
    }
    this.inkChanged();
  }

  close() {
    this.stops.forEach((f) => f());
    this.stops = [];
    this.inflight.forEach((r) => r.stop.abort());
    this.talk?.abort();
    void this.flush().finally(() => Object.values(this.timers).forEach(clearTimeout));
    this.editor = null;
  }

  get page(): string {
    return this.editor?.getCurrentPageId() ?? 'page:page';
  }
  /** Lines on this page, top to bottom. */
  get lines(): Line[] {
    return inOrder(this.session.lines, this.page);
  }

  private inkChanged() {
    const { observe } = settings();
    // Boxes and removed lines update at once; reading waits for a pause.
    this.later('read', observe.on && observe.mode !== 'manual' ? observe.delay : 300, () => {
      if (this.editor?.inputs.isPointing) return this.inkChanged();
      void this.read(observe.on && observe.mode !== 'manual' ? 'changed' : 'none');
    });
  }

  /** `none` only refreshes positions; `failed` also tries lines that failed before; `selected` rereads the selection. */
  async read(what: 'none' | 'changed' | 'failed' | 'selected'): Promise<void> {
    const { editor } = this;
    if (!editor) return;
    const page = editor.getCurrentPageId();
    const { strokes, typed } = readBoard(editor, page);
    const { lines, changed } = reconcile(page, strokes, typed, this.session.lines);
    const selection = new Set<string>(editor.getSelectedShapeIds());
    const wanted = changed.filter(({ line }) => {
      const before = this.session.lines.find((l) => l.id === line.id);
      if (what === 'none') return false;
      if (what === 'selected') return line.shapes.some((id) => selection.has(id));
      return what === 'failed' || !(before?.state === 'failed' && before.hash === line.hash);
    });
    if (what === 'selected') {
      for (const line of lines.filter((l) => l.state === 'ready' && !isTyped(l) && l.shapes.some((id) => selection.has(id)))) {
        wanted.push({ line, ink: line.shapes.flatMap((id) => strokes.filter((s) => s.id === id).map((s) => s.points)) });
      }
    }
    const ids = new Set(wanted.map((w) => w.line.id));
    const merged = lines.map((l): Line => {
      if (ids.has(l.id)) return { ...l, state: 'reading' };
      const before = this.session.lines.find((x) => x.id === l.id);
      return before?.state === 'failed' && before.hash === l.hash ? { ...l, state: 'failed', error: before.error } : l;
    });
    const rest = this.session.lines.filter((l) => l.page !== page && editor.getPage(l.page as TLPageId));
    this.set({ lines: [...rest, ...merged], pages: editor.getPages().length });

    // Stop reading ink that no longer exists.
    for (const [id, r] of this.inflight) {
      if (merged.find((l) => l.id === id)?.hash !== r.hash) {
        r.stop.abort();
        this.inflight.delete(id);
      }
    }
    const fresh = wanted.filter((w) => this.inflight.get(w.line.id)?.hash !== w.line.hash);
    void this.check();
    if (!fresh.length) return;

    const stop = new AbortController();
    fresh.forEach((w) => this.inflight.set(w.line.id, { hash: w.line.hash, stop }));
    this.reading = true;
    this.emit();
    let out: Outcome[] | null = null;
    try {
      out = await readRows(fresh.map((w) => w.ink), stop.signal);
    } catch (error) {
      if (!stop.signal.aborted) out = fresh.map(() => ({ text: '', engine: '', agreed: false, alternatives: [], error: error instanceof Error ? error.message : String(error) }));
    }
    const results = new Map(fresh.map((w, i) => [w.line.id, { hash: w.line.hash, outcome: out?.[i] }]));
    fresh.forEach((w) => this.inflight.get(w.line.id)?.stop === stop && this.inflight.delete(w.line.id));
    this.reading = this.inflight.size > 0;
    if (out) {
      // Use a result only if the line still has the ink it was read from.
      this.set({ lines: this.session.lines.map((l) => {
        const r = results.get(l.id);
        return r?.outcome && r.hash === l.hash ? apply(l, r.outcome) : l;
      }) });
      await this.check();
    } else {
      this.emit();
      // One batch was stopped because part of it changed; read the rest again.
      if (this.editor) this.inkChanged();
    }
  }

  async check(): Promise<void> {
    const turn = ++this.checks;
    const page = this.page;
    const checked = await checkPage(inOrder(this.session.lines, page));
    if (turn !== this.checks) return;
    const byId = new Map(checked.map((l) => [l.id, l]));
    let differs = false;
    const lines = this.session.lines.map((l) => {
      const v = byId.get(l.id);
      if (!v || (v.status === l.status && v.note === l.note && v.misread === l.misread && v.mistake === l.mistake)) return l;
      differs = true;
      const next = { ...l, status: v.status, note: v.note, mistake: v.mistake, misread: v.misread };
      if (v.status === 'incorrect' && l.counted !== l.hash) {
        next.counted = l.hash;
        if (!this.readOnly) this.countMistake(next);
      }
      return next;
    });
    if (differs) this.set({ lines });
  }

  private countMistake(line: Line) {
    if (this.session.topic === DEMO) return; // the demo's mistake is ours, not the student's
    const id = uid();
    const activity: Activity = { id, at: Date.now(), type: 'mistake', mistake: line.mistake ?? 'other', session: this.session.id, topic: this.problemFor(line)?.topic };
    void put('activity', id, activity);
  }

  // ---------- corrections ----------

  private edit(id: string, f: (l: Line) => Line) {
    this.set({ lines: this.session.lines.map((l) => (l.id === id ? f(l) : l)) });
    void this.check();
  }
  correct(id: string, text: string) {
    const line = this.session.lines.find((l) => l.id === id);
    if (!line || !text.trim()) return;
    if (isTyped(line)) {
      const shape = this.editor?.getShape(line.shapes[0] as TLShapeId);
      if (shape && (shape.type) === 'equation') return rewriteEquation(this.editor!, line.shapes[0], text.trim());
      return;
    }
    this.edit(id, (l) => ({ ...l, text: text.trim(), corrected: true, state: 'ready', error: undefined, suggestion: undefined, engine: 'You' }));
  }
  /** Go back to letting the reader decide. */
  uncorrect(id: string) {
    this.edit(id, (l) => ({ ...l, corrected: false, suggestion: undefined, state: 'reading' }));
    void this.read('changed');
  }
  keep(id: string) {
    this.edit(id, (l) => ({ ...l, suggestion: undefined }));
  }
  setStart(id: string, start: boolean) {
    this.edit(id, (l) => ({ ...l, start }));
  }
  type(latex: string) {
    if (!this.editor || !latex.trim()) return;
    const last = this.lines[this.lines.length - 1];
    writeEquation(this.editor, latex.trim(), last?.box);
  }
  show(line: Line) {
    if (!this.editor) return;
    this.editor.setCurrentTool('select');
    this.editor.setSelectedShapes(line.shapes.filter((id) => this.editor!.getShape(id as TLShapeId)) as TLShapeId[]);
    this.editor.zoomToSelection({ animation: { duration: 200 } });
  }

  /** Text the student brought back from another website. */
  pasteReading(texts: string[], by: string) {
    const lines = this.lines.filter((l) => !isTyped(l));
    if (texts.length !== lines.length) {
      texts.forEach((t) => this.type(t));
      return 'added' as const;
    }
    const read = new Map(lines.map((l, i) => [l.id, texts[i]]));
    this.set({ lines: this.session.lines.map((l) => (read.has(l.id) ? { ...apply(l, { text: read.get(l.id)!, engine: '', agreed: false, alternatives: [] }), engine: by } : l)) });
    void this.check();
    return 'matched' as const;
  }
  pasteReply(text: string, by: string) {
    this.add({ id: uid(), role: 'tutor', at: Date.now(), by, text });
  }

  // ---------- tutor ----------

  problemFor(line?: Line): Problem | undefined {
    const { problems } = this.session;
    if (!problems.length) return undefined;
    const first = line ? blocks(this.lines).find((b) => b.some((l) => l.id === line.id))?.[0] : undefined;
    return problems.find((p) => first && first.text.replace(/\s/g, '') === p.latex.replace(/\s/g, '')) ?? problems[problems.length - 1];
  }

  /** The problem being talked about: the selected one, else the first with a mistake, else the last. */
  work(): Work {
    const all = blocks(this.lines);
    const selection = new Set<string>(this.editor?.getSelectedShapeIds() ?? []);
    const selected = this.lines.filter((l) => l.shapes.some((id) => selection.has(id))).map((l) => l.id);
    const block = all.find((b) => b.some((l) => selected.includes(l.id))) ?? all.find((b) => b.some((l) => l.status === 'incorrect')) ?? all[all.length - 1] ?? [];
    return { lines: block, selected, problem: this.problemFor(block[0]) };
  }

  private add(chat: Chat) {
    this.set({ chat: [...this.session.chat, chat] });
  }

  async ask(text: string, options: { mode?: TutorMode; image?: string; engine?: string } = {}): Promise<void> {
    const mode = options.mode ?? settings().tutorMode;
    const history = this.session.chat;
    this.talk?.abort();
    const talk = (this.talk = new AbortController());
    this.add({ id: uid(), role: 'student', text, at: Date.now(), image: Boolean(options.image) || undefined });
    this.typing = '';
    this.notice = '';
    this.emit();
    const work = this.work();
    const request = { text, mode, work, history, image: options.image, engine: options.engine, signal: talk.signal, onText: (t: string) => {
      this.typing = t;
      this.emit();
    } };
    try {
      const { demoItems, ...reply } = await ask(request);
      if (demoItems) reply.demo = await this.draw(reply.id, demoItems, work.lines);
      this.typing = null;
      this.add(reply);
    } catch (error) {
      this.typing = null;
      if (talk.signal.aborted) return this.emit();
      const why = error instanceof ProviderError ? error.message : 'Something went wrong while asking the tutor.';
      // The checker can still help when the AI can't be reached.
      const help = await offlineReply(mode, work, hintLevel(history, work), settings().revealAnswers).catch(() => '');
      this.add({ id: uid(), role: 'tutor', at: Date.now(), by: BY_CHECKER, text: help, warning: `${why} ${help ? "This answer comes from MathTutor's own checker instead." : ''}`.trim() });
    }
  }
  stopTalking() {
    this.talk?.abort();
    this.typing = null;
    this.emit();
  }

  private nudge() {
    const { observe } = settings();
    const now = Date.now();
    if (!observe.on || this.readOnly || this.typing !== null || this.reading || settings().tutorMode === 'exam' || now - this.lastNudge < observe.pause * 1000) return;
    if (observe.mode !== 'guided' && observe.mode !== 'continuous') return;
    // Wait until the student has paused.
    if (now - this.lastActive < 8000) return;
    const work = this.work();
    const bad = work.lines.find((l) => l.status === 'incorrect');
    const last = work.lines[work.lines.length - 1];
    const about = bad ?? (observe.mode === 'continuous' && last?.status === 'verified' ? last : undefined);
    const key = about && `${about.id}:${about.hash}:${about.text}`;
    if (!about || this.nudged === key) return;
    this.nudged = key!;
    this.lastNudge = now;
    void this.speakUp(work, Boolean(bad));
  }
  private nudged = '';

  private async speakUp(work: Work, mistake: boolean) {
    const engine = settings().tutor;
    const { conn, model } = split(engine);
    // Comments nobody asked for must never cost money.
    if (settings().observe.mode === 'continuous' && conn && !costsMoney(conn, model)) {
      try {
        const { demoItems: _unused, ...reply } = await ask({ text: mistake ? 'I may have made a mistake. Give me a short nudge.' : 'I just finished a step. Say one short thing about it.', mode: 'hint', work, history: this.session.chat, engine });
        return this.add(reply);
      } catch {
        /* fall through to the checker */
      }
    }
    const text = mistake ? await offlineReply('hint', work, 0, false) : 'That step is correct.';
    this.add({ id: uid(), role: 'tutor', at: Date.now(), by: BY_CHECKER, text });
  }

  // ---------- drawings ----------

  private async draw(id: string, items: DemoItem[], lines: Line[]): Promise<string | undefined> {
    if (!this.editor || this.readOnly) return undefined;
    this.showTutor.set(true);
    return (await drawDemo(this.editor, id, items, lines)) ? id : undefined;
  }
  /** Drawings that need no AI: worked steps, a graph of the current line, or a circle around the mistake. */
  async demonstrate(kind: 'steps' | 'graph' | 'mistake'): Promise<void> {
    const work = this.work();
    const id = uid();
    let items: DemoItem[] = [];
    let text = '';
    if (kind === 'steps') {
      const worked = await solution(work);
      items = worked ? [{ do: 'text', text: 'Worked solution' }, ...worked.steps.map((s): DemoItem => ({ do: 'equation', latex: s.latex, note: s.note.replace(/\$([^$]*)\$/g, '$1') }))] : [];
      text = 'I worked it out on the board, beside your work.';
    } else if (kind === 'mistake') {
      const at = work.lines.findIndex((l) => l.status === 'incorrect');
      items = at < 0 ? [] : [{ do: 'mark', line: at + 1, how: 'circle', note: 'Look at this step again' }];
      text = at < 0 ? '' : `I circled line ${at + 1}.`;
    } else {
      const text0 = work.lines[0]?.text ?? '';
      const [left, right] = text0.split('=');
      const curves = right === undefined ? [text0] : /^\s*(y|f\(x\))\s*$/.test(left) ? [right] : [left, right];
      items = text0 ? [{ do: 'graph', curves: curves.map((c) => c.trim()), x: [-10, 10] }] : [];
      text = curves.length > 1 ? 'Each side of your equation is one graph. The solutions are where they cross.' : 'Here is the graph.';
    }
    const demo = items.length ? await this.draw(id, items, work.lines) : undefined;
    this.add({ id, role: 'tutor', at: Date.now(), by: BY_CHECKER, demo, text: demo ? text : kind === 'mistake' ? 'There is no step marked wrong at the moment.' : 'I can only draw that for one equation or function that I can read. Check the first line of your work.' });
  }
  eraseDemo(id?: string) {
    if (!this.editor) return;
    removeDemo(this.editor, id);
    this.set({ chat: this.session.chat.map((c) => (!id || c.demo === id ? { ...c, demo: undefined } : c)) });
  }
  toggleTutor() {
    this.showTutor.set(!this.showTutor.get());
    this.emit();
  }
  reveal(id: string) {
    this.set({ chat: this.session.chat.map((c) => (c.id === id ? { ...c, hidden: undefined } : c)) });
  }
  say(notice: string) {
    this.notice = notice;
    this.emit();
    if (notice) this.later('notice', 8000, () => this.say(''));
  }
}

export function useWorkspace(w: Workspace): Workspace {
  useSyncExternalStore(w.subscribe, w.version);
  return w;
}

/** Hold the session while it is open, so two tabs can't overwrite each other's board. */
export async function openSession(id: string): Promise<{ workspace: Workspace; board: unknown; release: () => void } | null> {
  const session = await get<Session>('session', id);
  if (!session) return null;
  let release = () => undefined as void;
  const mine = !navigator.locks || await new Promise<boolean>((resolve) => {
    void navigator.locks.request(`mathtutor-${id}`, { ifAvailable: true }, (lock) => {
      resolve(Boolean(lock));
      return lock ? new Promise<void>((done) => (release = done)) : undefined;
    });
  });
  const board = await get('board', id);
  return { workspace: new Workspace(session, !mine), board, release };
}
