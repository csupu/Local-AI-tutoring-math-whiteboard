/** A guided first session: each task ticks itself off when it has really been done on a real whiteboard. */

import { newSession } from '../lib/data';
import { useList } from '../lib/store';
import { update, useSettings } from '../lib/settings';
import type { Session } from '../lib/types';
import { Button, StatusMark } from '../ui/kit';
import { go } from '../ui/router';

const TITLE = 'My first whiteboard';
const ink = (s: Session) => s.lines.filter((l) => !l.hash.startsWith('t:'));
const TASKS: { what: string; how: string; done?: (s: Session) => boolean }[] = [
  { what: 'Write a line by hand', how: 'Choose the pen and write 2x + 6 = 14 on the board.', done: (s) => ink(s).length > 0 },
  { what: 'See it as text', how: 'Look under My steps, or press the mark beside your writing.', done: (s) => ink(s).some((l) => l.state === 'ready') },
  { what: 'Correct a line', how: 'Open the line, change the text and press Save.', done: (s) => ink(s).some((l) => l.corrected) },
  { what: 'Write the next step and see it marked', how: 'Write 2x = 8 underneath.', done: (s) => s.lines.some((l) => l.status === 'verified') },
  { what: 'Ask for a hint', how: 'Open the Tutor tab. Help style changes how much it tells you.', done: (s) => s.chat.some((c) => c.role === 'student') },
  { what: 'Get a drawing', how: 'Press Draw the graph. Remove it again with Remove drawing.', done: (s) => s.chat.some((c) => c.demo) },
  { what: 'Change size, color and paper', how: 'The gear in the drawing tools. The eraser has its own size.' },
  { what: 'Ask about one part', how: 'Choose Select, drag around a line, then press Ask about this.' },
  { what: 'Switch models', how: 'Use the Tutor menu at the top. Your work stays exactly as it is.' },
];

export default function Tutorial() {
  const sessions = useList<Session>('session');
  const { tutorialDone } = useSettings();
  const mine = sessions?.find((s) => s.title === TITLE);
  return (
    <>
      <p className="lead">Try these on a real whiteboard. Everything is saved by itself, so you can come back to this list at any time from Help.</p>
      <Button kind="main" icon="board" onClick={() => {
        update({ tutorialDone: true });
        void (mine ? Promise.resolve(mine.id) : newSession({ title: TITLE })).then((id) => go(`/board/${id}`));
      }}>{mine ? 'Continue on my whiteboard' : 'Open a whiteboard'}</Button>
      <ol className="tasks">
        {TASKS.map((t) => {
          const done = Boolean(mine && t.done?.(mine));
          return <li key={t.what} className={done ? 'done' : ''}>{done ? <StatusMark status="verified" /> : <span className="mark" />}<div><strong>{t.what}</strong><p>{t.how}</p></div></li>;
        })}
      </ol>
      {tutorialDone && <p className="hint">To come back here from the whiteboard, open Help and choose the tutorial.</p>}
    </>
  );
}
