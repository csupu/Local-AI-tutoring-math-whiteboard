/** Reads a photo or screenshot that was placed on the board. The student checks the text before it is used. */

import { useState } from 'react';
import type { TLImageShape } from 'tldraw';
import type { Workspace } from '../../board/workspace';
import { selectionPicture } from '../../board/picture';
import { BUILT_IN, engineName, readImage } from '../../recognition/engines';
import { plan } from '../../recognition/manager';
import { cleanPhoto } from '../../recognition/render';
import { Button, Dialog, Notice } from '../../ui/kit';
import MathText from '../../ui/MathText';

export const picturesOn = (w: Workspace): TLImageShape[] => (w.editor?.getSelectedShapes().filter((s): s is TLImageShape => s.type === 'image') ?? []);

export default function ReadPicture({ w, onClose }: { w: Workspace; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<{ busy: boolean; error?: string; by?: string }>({ busy: false });
  const engines = plan().filter((e) => e !== BUILT_IN);

  const read = async () => {
    setState({ busy: true });
    let error = 'No model that reads pictures is set up.';
    const source = await selectionPicture(w.editor!);
    for (const engine of engines) {
      for (const enhance of [true, false]) {
        try {
          const { texts } = await readImage(engine, await cleanPhoto(source!, enhance));
          if (texts.length) {
            setText(texts.join('\n'));
            return setState({ busy: false, by: engineName(engine) });
          }
          error = 'The model found no mathematics in the picture.';
        } catch (e) {
          error = (e as Error).message;
        }
      }
    }
    setState({ busy: false, error });
  };

  return (
    <Dialog title="Read this picture" onClose={onClose}>
      {!engines.length && <Notice kind="warn">Photos need a model that reads pictures. The built-in reader only follows pen strokes. <a href="#/providers">Connect one</a></Notice>}
      {text === null ? (
        <>
          <p>The picture is turned into text you can check first. Nothing on the board changes until you add it.</p>
          <Button kind="main" disabled={state.busy || !engines.length} onClick={() => void read()}>{state.busy ? 'Reading…' : 'Read picture'}</Button>
        </>
      ) : (
        <>
          <label className="field">Check each line, then add it to your work
            <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="preview">{text.split('\n').filter(Boolean).map((t, i) => <div key={i}><MathText text={`$${t}$`} /></div>)}</div>
          <p className="hint">Read by {state.by}.</p>
          <Button kind="main" onClick={() => {
            text.split('\n').filter((t) => t.trim()).forEach((t) => w.type(t));
            onClose();
          }}>Add to the board</Button>
        </>
      )}
      {state.error && <Notice kind="bad">{state.error}</Notice>}
    </Dialog>
  );
}
