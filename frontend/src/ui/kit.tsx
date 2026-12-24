/** Small building blocks shared by every page. */

import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { Status } from '../lib/types';
import Icon, { type IconName } from './Icon';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'main' | 'plain' | 'quiet' | 'danger'; icon?: IconName };
export function Button({ kind = 'plain', icon, children, className = '', ...rest }: ButtonProps) {
  return <button type="button" className={`button ${kind} ${className}`} {...rest}>{icon && <Icon name={icon} size={18} />}{children}</button>;
}

/** An icon alone always carries a name for screen readers and a tooltip. */
export function IconButton({ icon, label, on, className = '', ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: IconName; label: string; on?: boolean }) {
  return <button type="button" className={`icon-button ${on ? 'on' : ''} ${className}`} aria-label={label} title={label} aria-pressed={on} {...rest}><Icon name={icon} /></button>;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function Select<T extends string | number>({ label, hint, value, options, onChange }: { label: string; hint?: ReactNode; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])}>
          {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </select>
      )}
    </Field>
  );
}

export function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: ReactNode; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="toggle">
      <input id={id} type="checkbox" role="switch" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>{label}{hint && <span className="hint">{hint}</span>}</label>
    </div>
  );
}

export function Range({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <Field label={`${label}: ${value}${unit}`}>
      {(id) => <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />}
    </Field>
  );
}

/** One choice out of several, shown as a list of described options. */
export function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; title: string; body?: ReactNode; disabled?: boolean }[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset className="choices">
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.value} className={`choice ${value === o.value ? 'on' : ''}`}>
          <input type="radio" name={name} checked={value === o.value} disabled={o.disabled} onChange={() => onChange(o.value)} />
          <span><strong>{o.title}</strong>{o.body && <span className="choice-body">{o.body}</span>}</span>
        </label>
      ))}
    </fieldset>
  );
}

const MARKS: Record<Status, { icon: IconName; word: string }> = {
  given: { icon: 'right', word: 'Starting line' }, verified: { icon: 'check', word: 'Correct' }, incorrect: { icon: 'close', word: 'Incorrect' },
  ambiguous: { icon: 'question', word: 'Needs a look' }, unsupported: { icon: 'minus', word: 'Not checked' }, unable: { icon: 'question', word: "Couldn't check" },
};
export const statusWord = (s: Status): string => MARKS[s].word;
export function StatusMark({ status, size = 16 }: { status: Status; size?: number }) {
  return <span className={`mark ${status}`} role="img" aria-label={MARKS[status].word} title={MARKS[status].word}><Icon name={MARKS[status].icon} size={size} /></span>;
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={id} onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="dialog-body">
        <header><h2 id={id}>{title}</h2><IconButton icon="close" label="Close" onClick={onClose} /></header>
        {children}
      </div>
    </dialog>
  );
}

export function Confirm({ title, body, action, onYes, onClose }: { title: string; body: ReactNode; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div>{body}</div>
      <div className="row end">
        <Button onClick={onClose}>Cancel</Button>
        <Button kind="danger" onClick={() => (onYes(), onClose())}>{action}</Button>
      </div>
    </Dialog>
  );
}

/** A button that opens a small menu and closes on the next click anywhere. */
export function Menu({ icon, label, children, text }: { icon: IconName; label: string; text?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const shut = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', shut);
    document.addEventListener('keydown', shut);
    return () => {
      document.removeEventListener('pointerdown', shut);
      document.removeEventListener('keydown', shut);
    };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      {text ? <Button icon={icon} aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>{text}</Button>
        : <IconButton icon={icon} label={label} aria-expanded={open} onClick={() => setOpen(!open)} />}
      {open && <div className="menu-list" onClick={(e) => (e.target as HTMLElement).closest('button') && setOpen(false)}>{children}</div>}
    </div>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'good' | 'bad' | 'warn'; children: ReactNode }) {
  return <div className={`notice ${kind}`} role={kind === 'bad' ? 'alert' : 'status'}>{children}</div>;
}

export const ago = (at: number): string => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return `Today at ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  return days === 1 ? 'Yesterday' : days < 7 ? `${days} days ago` : new Date(at).toLocaleDateString();
};
export const duration = (seconds: number): string => {
  const m = Math.round(seconds / 60);
  return m < 1 ? 'Less than a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
