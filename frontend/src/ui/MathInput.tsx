/** Type mathematics as plain text or LaTeX, with a live preview and buttons for symbols. */

import { useRef, type FormEvent } from 'react';
import MathText from './MathText';
import { Button } from './kit';

const KEYS: [string, string, number?][] = [
  ['x', 'x'], ['y', 'y'], ['=', '='], ['+', '+'], ['−', '-'], ['·', '\\cdot '], ['a/b', '\\frac{}{}', 6], ['x²', '^{2}'], ['xⁿ', '^{}', 2], ['√', '\\sqrt{}', 6],
  ['( )', '()', 1], ['±', '\\pm '], ['π', '\\pi '], ['<', '<'], ['>', '>'], ['≤', '\\le '], ['≥', '\\ge '], ['|x|', '||', 1], ['log', '\\log_{}()', 6], ['sin', '\\sin()', 5], ['i', 'i'],
];

export default function MathInput({ value, onChange, onSubmit, label, action, busy, autoFocus }: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; label: string; action: string; busy?: boolean; autoFocus?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const insert = (text: string, caret = text.length) => {
    const el = ref.current!;
    const a = el.selectionStart ?? value.length, b = el.selectionEnd ?? a;
    onChange(value.slice(0, a) + text + value.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + caret, a + caret);
    });
  };
  return (
    <form className="math-input" onSubmit={(e: FormEvent) => (e.preventDefault(), value.trim() && onSubmit())}>
      <div className="math-keys" role="group" aria-label="Symbols">
        {KEYS.map(([name, text, caret]) => <button key={name} type="button" onClick={() => insert(text, caret)}>{name}</button>)}
      </div>
      <div className="row">
        <input ref={ref} aria-label={label} placeholder={label} value={value} autoFocus={autoFocus} autoComplete="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} />
        <Button kind="main" type="submit" disabled={busy || !value.trim()}>{action}</Button>
      </div>
      {value.trim() && <div className="preview"><MathText text={`$${value.replace(/\$/g, '')}$`} /></div>}
    </form>
  );
}
