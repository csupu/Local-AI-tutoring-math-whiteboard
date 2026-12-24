/** Choose a model from every connected provider. Lists come from the providers themselves. */

import { useEffect, useState } from 'react';
import { useSettings, type EngineRef } from '../lib/settings';
import { costsMoney, isLocal, models, nameOf, type Model } from '../providers';
import { BUILT_IN } from '../recognition/engines';
import { Field } from './kit';

export function useModels(): { conn: string; name: string; models: Model[]; error?: string }[] {
  const { connections, localOnly } = useSettings();
  const [found, setFound] = useState<Record<string, { models: Model[]; error?: string }>>({});
  useEffect(() => {
    let live = true;
    for (const c of connections) {
      void models(c).then((m) => ({ models: m }), (e: Error) => ({ models: [], error: e.message }))
        .then((r) => live && setFound((f) => ({ ...f, [c.id]: r })));
    }
    return () => void (live = false);
  }, [connections]);
  return connections.map((c) => {
    const f = found[c.id];
    return { conn: c.id, name: nameOf(c), error: f?.error, models: (f?.models ?? []).filter((m) => !localOnly || (isLocal(c, m.id) && !m.cloud)) };
  });
}

export function EngineSelect({ label, hint, value, use, none, onChange, bare }: {
  label: string; hint?: string; value: EngineRef; use: 'handwriting' | 'tutoring'; none: string; onChange: (v: EngineRef) => void; bare?: boolean;
}) {
  const groups = useModels();
  const { connections } = useSettings();
  const known = value === '' || value === BUILT_IN || groups.some((g) => g.models.some((m) => `${g.conn}/${m.id}` === value));
  const select = (id?: string) => (
    <select id={id} aria-label={bare ? label : undefined} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {use === 'handwriting' && <option value={BUILT_IN}>Built-in reader (free, on this device)</option>}
      {!known && <option value={value}>{value.slice(value.indexOf('/') + 1)}</option>}
      {groups.map((g) => {
        const c = connections.find((x) => x.id === g.conn)!;
        const usable = g.models.filter((m) => use === 'tutoring' || m.vision !== false);
        return usable.length > 0 && (
          <optgroup key={g.conn} label={g.name}>
            {usable.map((m) => {
              const tags = [m.free && 'free', costsMoney(c, m.id) && 'paid', m.cloud && 'cloud', use === 'handwriting' && m.vision === null && 'images untested'].filter(Boolean).join(', ');
              return <option key={m.id} value={`${g.conn}/${m.id}`}>{m.name}{tags && ` (${tags})`}</option>;
            })}
          </optgroup>
        );
      })}
    </select>
  );
  return bare ? select() : <Field label={label} hint={hint}>{select}</Field>;
}
