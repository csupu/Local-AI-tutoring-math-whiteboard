import { useRef, useState } from 'react';
import { download } from '../board/export';
import { deleteSession, duplicate, exportSession, importFile, newSession, unusedSession, UNTITLED } from '../lib/data';
import { put, useList } from '../lib/store';
import type { Session } from '../lib/types';
import { ago, Button, Confirm, Dialog, duration, Field, Menu, Notice } from '../ui/kit';
import MathText from '../ui/MathText';
import { go } from '../ui/router';
import { display } from '../recognition/latex';

export const startBlank = async () => go(`/board/${(await unusedSession()) ?? (await newSession())}`);

/** An untitled session is easier to recognize by its first line. */
export const SessionName = ({ s }: { s: Session }) => (s.title === UNTITLED && s.lines[0]?.text ? <MathText text={display(s.lines[0].text)} /> : <>{s.title}</>);

export default function Sessions() {
  const all = useList<Session>('session');
  const [find, setFind] = useState('');
  const [archived, setArchived] = useState(false);
  const [removing, setRemoving] = useState<Session | null>(null);
  const [editing, setEditing] = useState<Session | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  if (!all) return <main className="loading">Loading…</main>;
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (s: Session) => [s.title, s.topic, s.notes, ...s.lines.map((l) => l.text), ...s.chat.map((c) => c.text)].join(' ').toLowerCase();
  const shown = all.filter((s) => s.archived === archived && words.every((w) => text(s).includes(w))).sort((a, b) => b.updated - a.updated);
  return (
    <main className="page">
      <div className="row between"><h1>Sessions</h1><div className="row"><Button onClick={() => file.current?.click()}>Import</Button><Button kind="main" icon="plus" onClick={() => void startBlank()}>New whiteboard</Button></div></div>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void f.text().then(importFile).then((r) => setSaid({ ok: true, text: `Added ${r.sessions} ${r.sessions === 1 ? 'session' : 'sessions'}.` }), (x: Error) => setSaid({ ok: false, text: x.message }));
      }} />
      <div className="row"><input type="search" aria-label="Search sessions" placeholder="Search titles, steps and conversations" value={find} onChange={(e) => setFind(e.target.value)} />
        <label className="check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived</label></div>
      {said && <Notice kind={said.ok ? 'good' : 'bad'}>{said.text}</Notice>}
      {!shown.length && <p>{find ? `Nothing matches "${find}".` : archived ? 'Nothing is archived.' : 'No sessions yet. Start a whiteboard and it is saved here as you work.'}</p>}
      <ul className="sessions">
        {shown.map((s) => {
          const wrong = s.lines.filter((l) => l.status === 'incorrect').length;
          return (
            <li key={s.id}>
              <a href={`#/board/${s.id}`}>
                <strong><SessionName s={s} /></strong>
                <span>{[s.topic !== s.title && s.topic, ago(s.updated), `${s.lines.length} ${s.lines.length === 1 ? 'step' : 'steps'}`, wrong && `${wrong} to fix`, s.pages > 1 && `${s.pages} pages`, s.seconds >= 60 && duration(s.seconds)].filter(Boolean).join(', ')}</span>
              </a>
              <Menu icon="more" label={`Options for ${s.title}`}>
                <button type="button" onClick={() => setEditing(s)}>Rename and notes</button>
                <button type="button" onClick={() => void duplicate(s.id)}>Duplicate</button>
                <button type="button" onClick={() => void exportSession(s.id).then((t) => download(`${s.title}.mathtutor.json`, t))}>Export</button>
                <button type="button" onClick={() => void put('session', s.id, { ...s, archived: !s.archived })}>{s.archived ? 'Take out of archive' : 'Archive'}</button>
                <button type="button" onClick={() => setRemoving(s)}>Delete</button>
              </Menu>
            </li>
          );
        })}
      </ul>
      {removing && <Confirm title={`Delete "${removing.title}"?`} body="This deletes the whiteboard, its steps and its conversation. It can't be undone. Export it first if you might want it back." action="Delete" onYes={() => void deleteSession(removing.id)} onClose={() => setRemoving(null)} />}
      {editing && <Edit s={editing} onClose={() => setEditing(null)} />}
    </main>
  );
}

function Edit({ s, onClose }: { s: Session; onClose: () => void }) {
  const [title, setTitle] = useState(s.title);
  const [topic, setTopic] = useState(s.topic);
  const [notes, setNotes] = useState(s.notes);
  return (
    <Dialog title="Rename and notes" onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        void put('session', s.id, { ...s, title: title.trim() || s.title, topic, notes });
        onClose();
      }}>
        <Field label="Title">{(id) => <input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="Topic">{(id) => <input id={id} value={topic} onChange={(e) => setTopic(e.target.value)} />}</Field>
        <Field label="Notes">{(id) => <textarea id={id} rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
        <Button kind="main" type="submit">Save changes</Button>
      </form>
    </Dialog>
  );
}
