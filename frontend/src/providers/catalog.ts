/** What each provider offers. Checked against the providers' own documentation in December 2026. */

import type { Connection, ConnectionKind } from '../lib/settings';

export interface ProviderCard {
  kind: ConnectionKind | 'comer' | 'none';
  name: string;
  summary: string;
  where: 'This computer' | 'Cloud' | 'Your choice';
  reads: 'Yes' | 'Depends on the model' | 'No';
  tutors: 'Yes' | 'No';
  signIn: string;
  free: string;
  charges: string;
  effort: 'None' | 'Easy' | 'Moderate';
  keyUrl?: string;
  /** Official site for copy-and-paste use when no direct connection is allowed. */
  handoff?: { name: string; url: string; note: string };
  /** How to get connected, one action per entry. */
  guide?: string[];
  privacy?: string;
  metered?: boolean;
}

export const CARDS: ProviderCard[] = [
  {
    kind: 'comer', name: 'Built-in handwriting reader', where: 'This computer', reads: 'Yes', tutors: 'No', effort: 'None',
    summary: 'A small math reader that runs inside this page. It handles single expressions and equations, not sentences.',
    signIn: 'None', free: 'Free', charges: 'Never. It downloads 8 MB the first time.',
    privacy: 'Your handwriting is read on this device and is not sent anywhere.',
  },
  {
    kind: 'ollama', name: 'Ollama', where: 'This computer', reads: 'Depends on the model', tutors: 'Yes', effort: 'Moderate',
    summary: 'Runs open AI models on your own computer. Best with a graphics card that has 8 GB of memory or more.',
    signIn: 'None', free: 'Free', charges: 'Never for models on your computer.',
    privacy: 'Everything stays on this computer, unless you pick a model Ollama marks as cloud.',
    guide: ['Install Ollama from ollama.com and start it.', 'Download a model that reads images, for example gemma4:12b (about 8 GB).', 'Press Connect. MathTutor finds your models.'],
  },
  {
    kind: 'gemini', name: 'Gemini', where: 'Cloud', reads: 'Yes', tutors: 'Yes', effort: 'Easy',
    summary: "Google's models, with a free allowance that needs no payment card.",
    signIn: 'Free key from Google AI Studio', free: 'Free allowance on several models. Your limits are shown in AI Studio.',
    charges: 'Only if you turn on billing in your Google project.',
    keyUrl: 'https://aistudio.google.com/apikey',
    privacy: 'On the free allowance, Google may use what you send, including images, to improve its products. Do not send personal information.',
    guide: ['Open Google AI Studio and sign in with a Google account.', 'Choose Create API key and copy it.', 'Paste the key here and press Connect.'],
  },
  {
    kind: 'openrouter', name: 'OpenRouter', where: 'Cloud', reads: 'Depends on the model', tutors: 'Yes', effort: 'Easy',
    summary: 'One account that reaches models from many companies, including some free ones.',
    signIn: 'Your OpenRouter account', free: 'Models marked free, with a small daily request limit.',
    charges: 'Other models use your OpenRouter credits.',
    keyUrl: 'https://openrouter.ai/settings/keys',
    privacy: 'Requests pass through OpenRouter to the company that runs the model. Free models may keep what you send.',
    guide: ['Press Sign in with OpenRouter, or create a key on their site.', 'Choose a model marked free to avoid charges.'],
  },
  {
    kind: 'chatgpt', name: 'ChatGPT Plus or Pro', where: 'Cloud', reads: 'Yes', tutors: 'Yes', effort: 'Easy',
    summary: 'Uses the ChatGPT plan you already pay for, through OpenAI’s own sign-in. Works in the downloaded app.',
    signIn: 'ChatGPT sign-in', free: 'Included in Plus and Pro, within your plan’s limits.', charges: 'None beyond your plan.',
    handoff: { name: 'ChatGPT', url: 'https://chatgpt.com/', note: 'OpenAI only allows a direct connection for Plus and Pro in apps that run on your computer. With a free account you copy and paste instead.' },
    guide: ['Press Sign in with ChatGPT. OpenAI’s page opens in a new tab.', 'Approve MathTutor, then come back here.'],
  },
  {
    kind: 'openai', name: 'OpenAI API', where: 'Cloud', reads: 'Yes', tutors: 'Yes', effort: 'Easy', metered: true,
    summary: 'OpenAI models billed by use. This is separate from a ChatGPT plan.',
    signIn: 'API key', free: 'No', charges: 'Every request is billed to your OpenAI account.',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  {
    kind: 'anthropic', name: 'Claude', where: 'Cloud', reads: 'Yes', tutors: 'Yes', effort: 'Easy', metered: true,
    summary: 'Anthropic’s models. A key connects directly. Free, Pro and Max accounts work by copy and paste.',
    signIn: 'API key', free: 'By copy and paste with a free Claude account.', charges: 'Requests made with a key are billed to your Anthropic account.',
    keyUrl: 'https://platform.claude.com/settings/keys',
    handoff: { name: 'Claude', url: 'https://claude.ai/new', note: 'Anthropic does not let other apps sign in with a Free, Pro or Max account, so you copy and paste instead.' },
  },
  {
    kind: 'opencode', name: 'OpenCode', where: 'Cloud', reads: 'Depends on the model', tutors: 'Yes', effort: 'Easy', metered: true,
    summary: 'Uses the OpenCode model service only. MathTutor never runs the OpenCode coding agent, so nothing can touch your files.',
    signIn: 'OpenCode key', free: 'Free models only work inside OpenCode itself.', charges: 'Requests are billed to your OpenCode balance.',
    keyUrl: 'https://opencode.ai/auth',
  },
  {
    kind: 'custom', name: 'Another service', where: 'Your choice', reads: 'Depends on the model', tutors: 'Yes', effort: 'Moderate',
    summary: 'Any service that speaks the OpenAI format, such as LM Studio, llama.cpp, vLLM or a school server.',
    signIn: 'Depends on the service', free: 'Depends on the service', charges: 'Depends on the service',
    guide: ['Enter the address, usually ending in /v1.', 'Add a key if the service needs one.', 'The service must allow requests from this page (CORS).'],
  },
  {
    kind: 'none', name: 'No AI', where: 'This computer', reads: 'No', tutors: 'No', effort: 'None',
    summary: 'Type your steps, and MathTutor’s own checker still verifies them, gives hints and makes practice problems.',
    signIn: 'None', free: 'Free', charges: 'Never',
  },
];

export const card = (kind: ProviderCard['kind']): ProviderCard => CARDS.find((c) => c.kind === kind)!;

export const BASE_URLS: Record<Exclude<ConnectionKind, 'custom' | 'chatgpt'>, string> = {
  ollama: 'http://localhost:11434',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  openrouter: 'https://openrouter.ai/api/v1',
  opencode: 'https://opencode.ai/inference/openai/v1',
};

export const baseUrl = (c: Connection): string =>
  (c.url || BASE_URLS[c.kind as keyof typeof BASE_URLS] || '').replace(/\/+$/, '');
