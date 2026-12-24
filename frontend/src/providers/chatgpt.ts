/** ChatGPT plan use. The sign-in and its tokens stay in MathTutor's local service, not in the browser. */

import { api } from '../lib/edition';
import { events, fail, request } from './http';
import type { Adapter } from './types';

export interface ChatGptStatus {
  signed_in: boolean;
  email: string | null;
  plan: boolean;
}
export const chatgptStatus = () => api<ChatGptStatus>('/api/chatgpt');
export const chatgptLogin = () => api<{ url: string }>('/api/chatgpt/login', { method: 'POST' });
export const chatgptLogout = () => api<{ revoked: boolean }>('/api/chatgpt/logout', { method: 'POST' });

export const chatgpt: Adapter = {
  async models(_c, signal) {
    const reply = await request('/api/chatgpt/models', { signal });
    return ((await reply.json()) as { models: { id: string; name: string }[] }).models.map((m) => ({ ...m, vision: null }));
  },

  async chat(_c, r) {
    const reply = await request('/api/chatgpt/responses', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: r.signal,
      body: JSON.stringify({
        model: r.model,
        instructions: [...r.messages.filter((m) => m.role === 'system').map((m) => m.text),
          ...(r.schema ? [`Reply only with JSON that fits this schema: ${JSON.stringify(r.schema)}`] : [])].join('\n\n') || 'You are a mathematics tutor.',
        input: r.messages.filter((m) => m.role !== 'system').map((m) => ({
          role: m.role,
          content: [
            { type: m.role === 'user' ? 'input_text' : 'output_text', text: m.text },
            ...(m.images ?? []).map((image_url) => ({ type: 'input_image', image_url })),
          ],
        })),
      }),
    });
    let text = '';
    for await (const event of events(reply)) {
      const e = event as { type?: string; delta?: string; response?: { error?: { code?: string; message?: string } } };
      if (e.type === 'response.failed') {
        throw fail(/usage|quota|limit/i.test(e.response?.error?.code ?? '') ? 'quota' : 'server', e.response?.error?.message);
      }
      if (e.type === 'response.output_text.delta' && e.delta) {
        text += e.delta;
        r.onText?.(text);
      }
    }
    return { text };
  },
};
