/** Addresses look like #/practice?topic=linear, so the site works from any folder or file host. */

import { useSyncExternalStore } from 'react';

const read = () => location.hash.slice(1) || '/';
export const go = (to: string) => void (location.hash = to);
export const link = (to: string) => `#${to}`;

export function useRoute(): { path: string[]; query: URLSearchParams } {
  const hash = useSyncExternalStore((f) => {
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, read);
  const [path, query] = hash.split('?');
  return { path: path.split('/').filter(Boolean), query: new URLSearchParams(query) };
}
