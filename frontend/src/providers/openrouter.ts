/** OpenRouter's own sign-in (OAuth with PKCE), so nobody has to copy a key by hand. */

import { saveConnection, setSecret } from '../lib/settings';
import { request } from './http';

const VERIFIER = 'mathtutor.openrouter';
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function startOpenRouterLogin(): Promise<void> {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  sessionStorage.setItem(VERIFIER, verifier);
  const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const back = `${location.origin}${location.pathname}`;
  location.href = `https://openrouter.ai/auth?${new URLSearchParams({ callback_url: back, code_challenge: challenge, code_challenge_method: 'S256' })}`;
}

/** Called at start-up: finishes a sign-in if we have just come back from OpenRouter. */
export async function finishOpenRouterLogin(): Promise<boolean> {
  const code = new URLSearchParams(location.search).get('code');
  const verifier = sessionStorage.getItem(VERIFIER);
  if (!code || !verifier) return false;
  sessionStorage.removeItem(VERIFIER);
  history.replaceState(null, '', `${location.pathname}#/providers`);
  const reply = await request('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
  });
  const { key } = (await reply.json()) as { key: string };
  setSecret('openrouter', key);
  saveConnection({ id: 'openrouter', kind: 'openrouter' });
  return true;
}
