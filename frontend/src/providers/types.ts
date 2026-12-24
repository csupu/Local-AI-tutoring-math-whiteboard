import type { Connection } from '../lib/settings';

export interface Message {
  role: 'system' | 'user' | 'assistant';
  text: string;
  /** PNG or JPEG data URLs. */
  images?: string[];
}

export interface ChatRequest {
  model: string;
  messages: Message[];
  /** JSON schema for the reply, for services that can enforce one. */
  schema?: object;
  signal?: AbortSignal;
  onText?: (soFar: string) => void;
  timeoutMs?: number;
  maxTokens?: number;
}

export interface ChatResult {
  text: string;
  ms: number;
  tokens?: { input: number; output: number };
}

export interface Model {
  id: string;
  name: string;
  /** null: the service doesn't say, so it has to be tried. */
  vision: boolean | null;
  free?: boolean;
  /** Runs on someone else's computer even though Ollama lists it. */
  cloud?: boolean;
  bytes?: number;
  context?: number;
}

export type Trouble =
  | 'auth' | 'rate_limit' | 'quota' | 'network' | 'timeout' | 'model' | 'no_vision' | 'server' | 'blocked' | 'cancelled' | 'empty';

export class ProviderError extends Error {
  constructor(readonly kind: Trouble, message: string, readonly detail = '') {
    super(message);
  }
}

export interface Adapter {
  models(c: Connection, signal?: AbortSignal): Promise<Model[]>;
  chat(c: Connection, r: ChatRequest & { signal: AbortSignal }): Promise<Omit<ChatResult, 'ms'>>;
}
