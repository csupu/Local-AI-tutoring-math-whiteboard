/** Chat completions: OpenAI, Gemini, OpenRouter, OpenCode and any compatible service. */

import { secret, type Connection } from '../lib/settings';
import { baseUrl } from './catalog';
import { events, fail, request } from './http';
import type { Adapter, Model } from './types';

function headers(c: Connection): Record<string, string> {
  const key = secret(c.id);
  return {
    'content-type': 'application/json',
    ...(key ? { authorization: `Bearer ${key}` } : {}),
    ...(c.kind === 'openrouter' ? { 'x-title': 'MathTutor' } : {}),
  };
}

interface Listed {
  id: string;
  name?: string;
  display_name?: string;
  context_length?: number;
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  modalities?: { input?: string[]; output?: string[] };
  pricing?: { prompt?: string; completion?: string };
}

const NOT_CHAT = /embed|whisper|tts|audio|realtime|moderation|dall-e|imagen|image|veo|sora|transcri|rerank|aqa|lyria|live|robotics|guard/i;
// Google keeps these for paid projects; everything else on the list has a free allowance.
const GEMINI_PAID = /carbon|neon|-pro\b/i;

export const openai: Adapter = {
  async models(c, signal) {
    // OpenCode publishes which models read images on a separate, public list.
    const url = c.kind === 'opencode' ? 'https://opencode.ai/zen/v1/models' : `${baseUrl(c)}/models`;
    const reply = await request(url, { headers: headers(c), signal });
    const body = (await reply.json()) as { data?: Listed[] };
    return (body.data ?? []).map((m): Model & { chat: boolean } => {
      const id = m.id.replace(/^models\//, '');
      const inputs = m.architecture?.input_modalities ?? m.modalities?.input;
      const outputs = m.architecture?.output_modalities ?? m.modalities?.output;
      const free = c.kind === 'openrouter' ? Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0
        : c.kind === 'gemini' ? !GEMINI_PAID.test(id) : undefined;
      return {
        id, name: m.name ?? m.display_name ?? id, context: m.context_length, free,
        vision: inputs ? inputs.includes('image') : c.kind === 'gemini' && /^gemini/.test(id) ? true : null,
        chat: outputs ? outputs.includes('text') : !NOT_CHAT.test(id),
      };
    }).filter((m) => m.chat).map(({ chat: _chat, ...m }) => m);
  },

  async chat(c, r) {
    const reply = await request(`${baseUrl(c)}/chat/completions`, {
      method: 'POST', headers: headers(c), signal: r.signal,
      body: JSON.stringify({
        model: r.model, stream: true,
        ...(c.kind === 'custom' ? {} : { stream_options: { include_usage: true } }),
        ...(r.maxTokens ? { [c.kind === 'openai' ? 'max_completion_tokens' : 'max_tokens']: r.maxTokens } : {}),
        ...(r.schema ? { response_format: { type: 'json_schema', json_schema: { name: 'reply', schema: r.schema } } } : {}),
        messages: r.messages.map((m) => ({
          role: m.role,
          content: m.images?.length
            ? [...m.images.map((url) => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: m.text }]
            : m.text,
        })),
      }),
    });
    let text = '';
    let tokens: { input: number; output: number } | undefined;
    for await (const event of events(reply)) {
      const e = event as {
        error?: { message?: string; code?: unknown };
        usage?: { prompt_tokens: number; completion_tokens: number };
        choices?: { delta?: { content?: string }; finish_reason?: string }[];
      };
      if (e.error) throw fail(/rate|429/i.test(String(e.error.code)) ? 'rate_limit' : 'server', e.error.message);
      if (e.usage) tokens = { input: e.usage.prompt_tokens, output: e.usage.completion_tokens };
      if (e.choices?.[0]?.finish_reason === 'content_filter') throw fail('blocked');
      const piece = e.choices?.[0]?.delta?.content;
      if (piece) {
        text += piece;
        r.onText?.(text);
      }
    }
    return { text, tokens };
  },
};
