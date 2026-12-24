/** Copy-and-paste use of ChatGPT, Claude or Gemini for accounts that can't be connected directly. */

import { useEffect, useState } from 'react';
import type { Workspace } from '../../board/workspace';
import { useSettings } from '../../lib/settings';
import { parseReply } from '../../recognition/latex';
import { picture } from '../../recognition/render';
import { readBoard } from '../../board/ink';
import { selectionPicture } from '../../board/picture';
import { download } from '../../board/export';
import { groupLines } from '../../recognition/ink';
import { MODES } from '../../tutor/modes';
import { describe } from '../../tutor/tutor';
import { Button, Choices, Dialog, Notice, Select } from '../../ui/kit';
import MathText from '../../ui/MathText';

const SITES = {
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  claude: { name: 'Claude', url: 'https://claude.ai/new' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
};

const toBlob = (dataUrl: string) => fetch(dataUrl).then((r) => r.blob());

export default function Handoff({ w, onClose }: { w: Workspace; onClose: () => void }) {
  const { localOnly, tutorMode, level } = useSettings();
  const [site, setSite] = useState<keyof typeof SITES>('chatgpt');
  const [purpose, setPurpose] = useState<'read' | 'tutor'>('tutor');
  const [image, setImage] = useState<string>();
  const [reply, setReply] = useState('');
  const [said, setSaid] = useState('');
  const { name, url } = SITES[site];

  useEffect(() => {
    const { editor } = w;
    if (!editor) return;
    if (purpose === 'tutor') void selectionPicture(editor).then(setImage, () => setImage(undefined));
    else {
      const rows = groupLines(readBoard(editor, editor.getCurrentPageId()).strokes).map((g) => g.map((s) => s.points));
      setImage(rows.length ? picture(rows, { width: 6, smoothing: true }) : undefined);
    }
  }, [w, purpose]);

  const prompt = purpose === 'read'
    ? 'Transcribe the handwriting in the attached image into LaTeX. Write one line for each handwritten line. Copy every symbol exactly as written, including mistakes. Do not solve or correct anything. Reply with one code block and nothing else.'
    : `You are tutoring a student in ${level}. ${MODES[tutorMode].reveals ? 'Give a full solution.' : `${MODES[tutorMode].ask}. Do not give away the final answer.`} Write mathematics in LaTeX between dollar signs. The attached picture shows the whiteboard.\n\n${describe(w.work())}`;

  const copy = async (what: 'text' | 'image') => {
    try {
      if (what === 'text') await navigator.clipboard.writeText(prompt);
      else await navigator.clipboard.write([new ClipboardItem({ 'image/png': await toBlob(image!) })]);
      setSaid(what === 'text' ? 'Message copied.' : 'Picture copied.');
    } catch {
      setSaid(what === 'text' ? 'Your browser blocked copying. Select the message and copy it yourself.' : 'Your browser blocked copying. Save the picture instead.');
    }
  };
  const use = () => {
    const by = `${name}, pasted by you`;
    if (purpose === 'tutor') w.pasteReply(reply.trim(), by);
    else {
      const texts = parseReply(reply);
      if (!texts.length) return setSaid('There is no mathematics in that reply.');
      w.pasteReading(texts, by);
    }
    onClose();
  };

  return (
    <Dialog title="Use another AI by copy and paste" onClose={onClose} wide>
      <p>This works with free accounts. MathTutor is not connected to these websites and can't see what you do there.</p>
      {localOnly && <Notice kind="warn">You chose to keep everything on this computer. Pasting your work into a website sends it to that company.</Notice>}
      <div className="handoff">
        <div>
          <Select label="Website" value={site} options={Object.entries(SITES).map(([id, s]) => [id as keyof typeof SITES, s.name] as const)} onChange={setSite} />
          <Choices label="What do you want back?" value={purpose} onChange={setPurpose} options={[{ value: 'tutor', title: 'Help with my work' }, { value: 'read', title: 'My handwriting as text' }]} />
          {image && <img className="handoff-picture" src={image} alt="The picture to copy" />}
        </div>
        <ol className="numbered">
          <li><strong>Copy the message.</strong><textarea readOnly rows={5} aria-label="Message to copy" value={prompt} /><Button icon="copy" onClick={() => void copy('text')}>Copy message</Button></li>
          <li><strong>Copy the picture.</strong> {image ? <span className="row"><Button icon="copy" onClick={() => void copy('image')}>Copy picture</Button><Button icon="download" onClick={() => void toBlob(image).then((b) => download('mathtutor-board.png', b))}>Save picture</Button></span> : 'The board is empty, so there is no picture.'}</li>
          <li><strong>Open {name}</strong>, paste both and send. <a className="button plain" href={url} target="_blank" rel="noreferrer noopener">Open {name}</a></li>
          <li><strong>Paste the reply here.</strong><textarea rows={5} aria-label={`Reply from ${name}`} value={reply} onChange={(e) => setReply(e.target.value)} />
            {reply.trim() && <div className="preview"><MathText text={purpose === 'tutor' ? reply : parseReply(reply).map((t) => `$${t}$`).join('\n')} /></div>}
            <Button kind="main" disabled={!reply.trim()} onClick={use}>{purpose === 'tutor' ? 'Add to the conversation' : 'Use this text'}</Button></li>
        </ol>
      </div>
      <p role="status">{said}</p>
    </Dialog>
  );
}
