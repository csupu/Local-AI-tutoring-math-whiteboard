/** Claude through Anthropic's Messages API, called straight from the browser with the student's own key. */

import { secret, type Connection } from '../lib/settings';
import { baseUrl } from './catalog';
import { base64, events, fail, mime, request } from './http';
import type { Adapter } from './types';

const headers = (c: Connection) => ({
  'content-type': 'application/json',
  'x-api-key': secret(c.id),
  'anthropic-version': '2023-06-01',
  'anthropic-dangerous-direct-browser-access': 'true',
});

export const anthropic: Adapter = {
  async models(c, signal) {
    const reply = await request(`${baseUrl(c)}/models?limit=100`, { headers: headers(c), signal });
    const { data } = (await reply.json()) as { data: { id: string; display_name: string; capabilities?: { image_input?: { supported?: boolean } } }[] };
    return data.map((m) => ({ id: m.id, name: m.display_name, vision: m.capabilities?.image_input?.supported ?? null }));
  },

  async chat(c, r) {
    const reply = await request(`${baseUrl(c)}/messages`, {
      method: 'POST', headers: headers(c), signal: r.signal,
      body: JSON.stringify({
        model: r.model, stream: true, max_tokens: r.maxTokens ?? 8000,
        system: r.messages.filter((m) => m.role === 'system').map((m) => m.text).join('\n\n') || undefined,
        messages: r.messages.filter((m) => m.role !== 'system').map((m) => ({
          role: m.role,
          content: [
            ...(m.images ?? []).map((i) => ({ type: 'image', source: { type: 'base64', media_type: mime(i), data: base64(i) } })),
            { type: 'text', text: m.text },
          ],
        })),
        ...(r.schema ? { output_config: { format: { type: 'json_schema', schema: r.schema } } } : {}),
      }),
    });
    let text = '';
    let input = 0;
    let output = 0;
    for await (const event of events(reply)) {
      const e = event as {
        type: string;
        error?: { type?: string; message?: string };
        message?: { usage?: { input_tokens: number } };
        usage?: { output_tokens: number };
        delta?: { text?: string; stop_reason?: string };
      };
      if (e.type === 'error') throw fail(e.error?.type === 'rate_limit_error' ? 'rate_limit' : 'server', e.error?.message);
      if (e.message?.usage) input = e.message.usage.input_tokens;
      if (e.usage) output = e.usage.output_tokens;
      if (e.delta?.stop_reason === 'refusal') throw fail('blocked');
      if (e.type === 'content_block_delta' && e.delta?.text) {
        text += e.delta.text;
        r.onText?.(text);
      }
    }
    return { text, tokens: { input, output } };
  },
};
