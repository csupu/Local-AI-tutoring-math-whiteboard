/** What MathTutor read, line by line. Every line can be corrected. */

import { useEffect, useRef, useState } from 'react';
import type { Workspace } from '../../board/workspace';
import type { Line } from '../../lib/types';
import { useSettings } from '../../lib/settings';
import { display } from '../../recognition/latex';
import { isTyped } from '../../recognition/manager';
import { blocks } from '../../tutor/blocks';
import Icon from '../../ui/Icon';
import { Button, Notice, StatusMark, statusWord, Toggle } from '../../ui/kit';
import MathInput from '../../ui/MathInput';
import MathText from '../../ui/MathText';

export default function Steps({ w, picked, onPick, onInspect }: { w: Workspace; picked: string | null; onPick: (id: string | null) => void; onInspect: () => void }) {
  const lines = w.lines;
  const { recognition, tutorMode } = useSettings();
  const exam = tutorMode === 'exam';
  const problems = blocks(lines);
  const failed = lines.filter((l) => l.state === 'failed');
  if (!lines.length) {
    return (
      <div className="empty">
        <p>Write on the board and your steps appear here as text you can correct.</p>
        <p>You can also type steps with <strong>Type a step</strong> below the board.</p>
        {!recognition.primary && <Notice>No handwriting reader is chosen yet, so only typed steps are checked. <a href="#/settings/handwriting">Choose a reader</a></Notice>}
      </div>
    );
  }
  return (
    <div className="steps">
      {problems.map((block, i) => (
        <section key={block[0].id} aria-label={`Problem ${i + 1}`}>
          {problems.length > 1 && <h3>Problem {i + 1}</h3>}
          <ol>{block.map((l) => <Step key={l.id} w={w} line={l} open={picked === l.id} exam={exam} first={l === lines[0]} starts={l === block[0]} onOpen={(o) => onPick(o ? l.id : null)} />)}</ol>
        </section>
      ))}
      <div className="row">
        {failed.length > 0 && <Button icon="scan" onClick={() => void w.read('failed')}>Try unread lines again</Button>}
        <Button kind="quiet" icon="eye" onClick={onInspect}>See how it was read</Button>
      </div>
    </div>
  );
}

function Step({ w, line, open, exam, first, starts, onOpen }: { w: Workspace; line: Line; open: boolean; exam: boolean; first: boolean; starts: boolean; onOpen: (o: boolean) => void }) {
  const [draft, setDraft] = useState(line.text);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (open) {
      setDraft(line.text);
      ref.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [open, line.text]);
  const others = [...new Set([line.misread, line.suggestion, ...line.alternatives.map((a) => a.text)])].filter((t): t is string => Boolean(t) && t !== line.text);
  return (
    <li ref={ref} className={`step ${open ? 'open' : ''} ${exam ? '' : (line.status ?? '')}`}>
      <button type="button" className="step-line" aria-expanded={open} onClick={() => onOpen(!open)}>
        {line.state === 'reading' ? <span className="reading-dot" role="img" aria-label="Reading" /> : !exam && line.status ? <StatusMark status={line.status} /> : <span className="mark" />}
        <span className="step-text">{line.state === 'failed' ? <em>Couldn't read this line</em> : line.text ? <MathText text={display(line.text)} /> : <em>Reading…</em>}</span>
        {line.corrected && !isTyped(line) && <span className="tag">Corrected by you</span>}
        <Icon name="edit" size={16} />
      </button>
      {!open && line.suggestion && <p className="step-note">The writing changed since you corrected this. Open the line to decide which text is right.</p>}
      {!exam && line.note && line.status !== 'verified' && line.status !== 'unsupported' && <p className="step-note"><MathText text={line.note} /></p>}
      {!exam && line.status === 'verified' && line.note && <p className="step-note"><MathText text={line.note} /></p>}
      {line.state === 'failed' && <p className="step-note">{line.error}</p>}
      {open && (
        <div className="step-edit">
          <MathInput value={draft} onChange={setDraft} label="What did you write?" action="Save" autoFocus onSubmit={() => (w.correct(line.id, draft), onOpen(false))} />
          {others.length > 0 && (
            <div className="alternatives">
              <p>Or did you write:</p>
              {others.map((t) => <Button key={t} onClick={() => (w.correct(line.id, t), onOpen(false))}><MathText text={display(t)} /></Button>)}
              {line.suggestion && <Button kind="quiet" onClick={() => w.keep(line.id)}>Keep my text</Button>}
            </div>
          )}
          {!first && <Toggle label="A new problem starts here" value={starts} onChange={(v) => w.setStart(line.id, v)} />}
          <p className="hint">
            {isTyped(line) ? 'Typed by you.' : line.corrected ? 'Your correction. No reader will replace it.' : line.engine ? `Read by ${line.engine}${line.agreed ? ', and a second reader agreed' : ''}.` : ''}
            {!exam && line.status ? ` ${statusWord(line.status)}.` : ''}
          </p>
          <div className="row">
            <Button kind="quiet" icon="eye" onClick={() => w.show(line)}>Show on the board</Button>
            {line.corrected && !isTyped(line) && <Button kind="quiet" icon="scan" onClick={() => w.uncorrect(line.id)}>Read it again</Button>}
          </div>
        </div>
      )}
    </li>
  );
}
