import type { ExtensionSettings, OllamaClientConfig } from './types.ts';

export const DEFAULT_OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';
export const DEFAULT_MODEL = 'qwen3:4b';
export const DEFAULT_TRANSLATION_MODEL = 'translategemma:4b';
export const DEFAULT_NUM_CTX = 4096;
export const DEFAULT_TEMPERATURE = 0.1;
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_KEEP_ALIVE = '5m';
export const DEFAULT_DEBOUNCE_MS = 1500;
export const DEFAULT_MIN_TEXT_LENGTH = 20;

export const DEFAULT_OLLAMA_CONFIG: OllamaClientConfig = {
  endpoint: DEFAULT_OLLAMA_ENDPOINT,
  model: DEFAULT_MODEL,
  temperature: DEFAULT_TEMPERATURE,
  numCtx: DEFAULT_NUM_CTX,
  timeoutMs: DEFAULT_TIMEOUT_MS,
  keepAlive: DEFAULT_KEEP_ALIVE,
  disableThinking: true,
};

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  ollamaEndpoint: DEFAULT_OLLAMA_ENDPOINT,
  model: DEFAULT_MODEL,
  translationModel: DEFAULT_TRANSLATION_MODEL,
  defaultLanguage: 'auto',
  supportedLanguages: ['en', 'fr'],
  correctionMode: 'suggestion',
  debounceMs: DEFAULT_DEBOUNCE_MS,
  minTextLength: DEFAULT_MIN_TEXT_LENGTH,
  autoCorrectEnabled: false,
  suggestionsEnabled: true,
  excludedDomains: [],
  excludedSelectors: [],
  keepAlive: DEFAULT_KEEP_ALIVE,
  numCtx: DEFAULT_NUM_CTX,
  temperature: DEFAULT_TEMPERATURE,
  requestTimeoutMs: DEFAULT_TIMEOUT_MS,
};
