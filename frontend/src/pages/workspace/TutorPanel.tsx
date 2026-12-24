import { useEffect, useRef, useState } from 'react';
import type { Workspace } from '../../board/workspace';
import { selectionPicture } from '../../board/picture';
import { update, useSettings, type TutorMode } from '../../lib/settings';
import { split } from '../../providers';
import { engineName } from '../../recognition/engines';
import { MODES } from '../../tutor/modes';
import { BY_CHECKER } from '../../tutor/offline';
import { Button, IconButton, Notice } from '../../ui/kit';
import MathText from '../../ui/MathText';

export default function TutorPanel({ w, onHandoff }: { w: Workspace; onHandoff: () => void }) {
  const s = useSettings();
  const [text, setText] = useState('');
  const [picture, setPicture] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { chat } = w.session;
  const busy = w.typing !== null;
  const mode = MODES[s.tutorMode];

  useEffect(() => void end.current?.scrollIntoView({ block: 'end' }), [chat.length, w.typing]);

  const send = async (question: string, over?: TutorMode, engine?: string) => {
    if (!question.trim() || busy) return;
    setText('');
    const image = picture && w.editor ? await selectionPicture(w.editor).catch(() => undefined) : undefined;
    await w.ask(question.trim(), { mode: over, image, engine });
  };
  const connected = Boolean(s.tutor && split(s.tutor).conn);

  return (
    <div className="tutor">
      <div className="chat" aria-live="polite" aria-busy={busy}>
        {!chat.length && !busy && (
          <div className="empty">
            <p>{connected ? `${engineName(s.tutor)} can see your steps and the checker's marks.` : "MathTutor's checker can give hints, find mistakes and work problems out. It understands algebra, not free conversation."}</p>
            {!connected && <p><a href="#/providers">Connect an AI tutor</a> to ask questions in your own words, or <button type="button" className="linklike" onClick={onHandoff}>copy your work into ChatGPT, Claude or Gemini</button>.</p>}
          </div>
        )}
        {chat.map((c) => (
          <article key={c.id} className={`message ${c.role}`}>
            {c.warning && <Notice kind="warn"><MathText text={c.warning} /></Notice>}
            {c.hidden
              ? <Notice>This reply contains the answer. <Button onClick={() => w.reveal(c.id)}>Show it anyway</Button></Notice>
              : <MathText text={c.text} />}
            {c.image && <p className="by">Sent with a picture of the board.</p>}
            {c.role === 'tutor' && (
              <p className="by">
                {c.by ?? BY_CHECKER}
                {c.demo && <button type="button" className="linklike" onClick={() => w.eraseDemo(c.demo)}>Remove drawing</button>}
              </p>
            )}
          </article>
        ))}
        {busy && <article className="message tutor">{w.typing ? <MathText text={w.typing} /> : <span className="thinking">Thinking…</span>}</article>}
        <div ref={end} />
      </div>
      <div className="ask">
        <label className="mode"><span>Help style</span>
          <select value={s.tutorMode} onChange={(e) => update({ tutorMode: e.target.value as TutorMode })}>
            {Object.entries(MODES).map(([id, m]) => <option key={id} value={id}>{m.label}</option>)}
          </select>
        </label>
        <div className="quick">
          <Button kind="main" disabled={busy} onClick={() => void send(mode.ask)}>{mode.ask}</Button>
          {s.tutorMode !== 'exam' && (
            <>
              <Button disabled={busy} onClick={() => void w.demonstrate('mistake')}>Circle my mistake</Button>
              <Button disabled={busy} onClick={() => void w.demonstrate('graph')}>Draw the graph</Button>
              {(MODES[s.tutorMode].reveals || s.revealAnswers) && <Button disabled={busy} onClick={() => void w.demonstrate('steps')}>Work it out on the board</Button>}
              {s.reasoner && s.reasoner !== s.tutor && <Button disabled={busy} title={engineName(s.reasoner)} onClick={() => void send(text || mode.ask, undefined, s.reasoner)}>Ask the stronger model</Button>}
            </>
          )}
        </div>
        <form className="row" onSubmit={(e) => (e.preventDefault(), void send(text))}>
          <textarea aria-label="Ask a question" rows={2} value={text} disabled={!connected} placeholder={connected ? 'Ask a question' : 'Connect an AI tutor to ask questions'} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), void send(text))} />
          {busy ? <IconButton icon="stop" label="Stop" onClick={() => w.stopTalking()} /> : <IconButton icon="send" label="Send" type="submit" disabled={!connected || !text.trim()} />}
        </form>
        {connected && <label className="check"><input type="checkbox" checked={picture} onChange={(e) => setPicture(e.target.checked)} /> Send a picture too (what you selected, or this page)</label>}
      </div>
    </div>
  );
}
