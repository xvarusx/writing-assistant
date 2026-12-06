import {
  buildCorrectionMessages,
  CORRECTION_RESPONSE_SCHEMA,
  validateCorrectionResponse,
  type OllamaChatMessage,
} from '../prompts/correction.ts';
import {
  buildAutoCorrectionMessages,
  AUTO_CORRECTION_RESPONSE_SCHEMA,
  validateAutoCorrectionResponse,
  type WordToCorrect,
} from '../prompts/auto-correction.ts';
import {
  buildEmailDraftMessages,
  buildRewritingMessages,
  EMAIL_DRAFT_RESPONSE_SCHEMA,
  REWRITING_RESPONSE_SCHEMA,
  validateEmailDraftResponse,
  validateRewritingResponse,
  type TransformAction,
} from '../prompts/rewriting.ts';
import {
  buildTranslationMessages,
  TRANSLATION_RESPONSE_SCHEMA,
  validateTranslationResponse,
} from '../prompts/translation.ts';
import {
  buildImprovementMessages,
  IMPROVEMENT_RESPONSE_SCHEMA,
  validateImprovementResponse,
} from '../prompts/improvement.ts';
import {
  buildSummarizeMessages,
  SUMMARIZE_RESPONSE_SCHEMA,
  validateSummarizeResponse,
} from '../prompts/summarize.ts';
import {
  buildExplainMessages,
  EXPLAIN_RESPONSE_SCHEMA,
  validateExplainResponse,
} from '../prompts/explain.ts';
import {
  buildRewriteMessages,
  REWRITE_RESPONSE_SCHEMA,
  validateRewriteResponse,
} from '../prompts/rewrite.ts';
import {
  buildCustomPromptMessages,
  CUSTOM_PROMPT_RESPONSE_SCHEMA,
  validateCustomPromptResponse,
} from '../prompts/custom-prompt.ts';
import { DEFAULT_OLLAMA_CONFIG } from '../shared/default.ts';
import { OllamaClientError, serializeError } from '../shared/errors.ts';
import type { TransformationResult } from '../shared/messages.ts';
import type {
  ConnectionStatus,
  CorrectionInput,
  CorrectionResult,
  EmailDraftResult,
  EmailTone,
  OllamaClientConfig,
  OllamaModelInfo,
  SupportedLanguage,
  TranslateResponse,
  ImproveResponse,
  TranslationInput,
  ImprovementInput,
  RewriteOptionId,
} from '../shared/types.ts';

export interface GenerateEmailInput {
  requestId: number;
  notes: string;
  tone: EmailTone;
  language?: SupportedLanguage;
  model?: string;
  signal?: AbortSignal;
}

export interface TransformInput {
  requestId: number;
  text: string;
  action: TransformAction;
  language?: SupportedLanguage;
  model?: string;
  signal?: AbortSignal;
}

export interface SummarizeInput {
  requestId: number;
  text: string;
  model?: string;
  signal?: AbortSignal;
}

export interface ExplainInput {
  requestId: number;
  text: string;
  model?: string;
  signal?: AbortSignal;
}

export interface RewriteInput {
  requestId: number;
  text: string;
  variant: RewriteOptionId;
  model?: string;
  signal?: AbortSignal;
}

export interface CustomPromptInput {
  requestId: number;
  instruction: string;
  contextText?: string;
  model?: string;
  signal?: AbortSignal;
}

interface OllamaTagsResponse {
  models?: Array<{
    name?: unknown;
    model?: unknown;
    size?: unknown;
    details?: {
      parameter_size?: unknown;
      quantization_level?: unknown;
    };
  }>;
}

interface OllamaChatResponse {
  model?: unknown;
  message?: {
    role?: unknown;
    content?: unknown;
  };
  error?: unknown;
}

export function normalizeEndpoint(rawEndpoint: string): string {
  const trimmed = rawEndpoint.trim();
  if (trimmed.length === 0) {
    throw new OllamaClientError('INVALID_ENDPOINT', 'Inference endpoint cannot be empty.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch (cause) {
    throw new OllamaClientError('INVALID_ENDPOINT', `Invalid inference endpoint URL: ${trimmed}`, {
      cause,
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new OllamaClientError(
      'INVALID_ENDPOINT',
      `Unsupported inference endpoint protocol "${parsed.protocol}". Expected http: or https:.`,
    );
  }

  return trimmed.replace(/\/+$/, '');
}

function modelMatches(installedName: string, configuredModel: string): boolean {
  if (installedName === configuredModel) {
    return true;
  }
  if (!configuredModel.includes(':') && installedName === `${configuredModel}:latest`) {
    return true;
  }
  return false;
}

function computeNumPredict(textLength: number): number {
  return Math.min(2048, Math.max(128, Math.ceil(textLength * 1.5)));
}

function createRequestSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; didTimeout: () => boolean; cleanup: () => void } {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('Inference request timed out', 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = (): void => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export class OllamaClient {
  private readonly config: OllamaClientConfig;
  private readonly fetchFn: typeof fetch;

  constructor(
    config?: Partial<OllamaClientConfig>,
    fetchFn: typeof fetch = fetch.bind(globalThis),
  ) {
    const merged: OllamaClientConfig = {
      ...DEFAULT_OLLAMA_CONFIG,
      ...config,
    };
    this.config = {
      ...merged,
      endpoint: normalizeEndpoint(merged.endpoint),
    };
    this.fetchFn = fetchFn;
  }

  getConfig(): Readonly<OllamaClientConfig> {
    return this.config;
  }

  async listModels(signal?: AbortSignal): Promise<OllamaModelInfo[]> {
    const data = await this.requestJson<OllamaTagsResponse>('/api/tags', { method: 'GET' }, signal);

    if (!Array.isArray(data.models)) {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'The selected inference backend did not return a valid model list.',
      );
    }

    const models: OllamaModelInfo[] = [];
    for (const item of data.models) {
      if (typeof item.name !== 'string' || item.name.length === 0) {
        continue;
      }
      const info: OllamaModelInfo = {
        name: item.name,
        model: typeof item.model === 'string' && item.model.length > 0 ? item.model : item.name,
        size: typeof item.size === 'number' ? item.size : 0,
      };
      if (typeof item.details?.parameter_size === 'string') {
        info.parameterSize = item.details.parameter_size;
      }
      if (typeof item.details?.quantization_level === 'string') {
        info.quantizationLevel = item.details.quantization_level;
      }
      models.push(info);
    }

    return models;
  }

  async checkConnection(signal?: AbortSignal): Promise<ConnectionStatus> {
    try {
      const availableModels = await this.listModels(signal);
      const hasConfiguredModel = availableModels.some(
        (m) => modelMatches(m.name, this.config.model) || modelMatches(m.model, this.config.model),
      );
      return {
        connected: true,
        endpoint: this.config.endpoint,
        availableModels,
        hasConfiguredModel,
      };
    } catch (error) {
      return {
        connected: false,
        endpoint: this.config.endpoint,
        availableModels: [],
        hasConfiguredModel: false,
        error: serializeError(error),
      };
    }
  }

  async correctText(input: CorrectionInput): Promise<CorrectionResult> {
    if (input.text.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Text to correct cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No model configured for the selected inference backend.');
    }

    const messages: OllamaChatMessage[] = buildCorrectionMessages(
      input.text,
      input.language ?? 'auto',
    );

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: CORRECTION_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.text.length),
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'The selected inference backend response did not include message content.',
        { retryable: true },
      );
    }

    const validated = validateCorrectionResponse(rawContent, input.text);
    const result: CorrectionResult = {
      originalText: input.text,
      correctedText: validated.correctedText,
      changed: validated.changed,
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };

    if (input.requestId !== undefined) {
      result.requestId = input.requestId;
    }

    return result;
  }

  async correctWord(input: { word: WordToCorrect; model?: string; signal?: AbortSignal }): Promise<{
    correctedText: string;
    changed: boolean;
    confidence: number;
    model: string;
    durationMs: number;
  }> {
    if (input.word.text.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Word to correct cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildAutoCorrectionMessages(input.word, input.word.language);

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: AUTO_CORRECTION_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.word.text.length * 2), // Small prediction for single word
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateAutoCorrectionResponse(rawContent, input.word.text);
    return {
      correctedText: validated.correctedText,
      changed: validated.changed,
      confidence: validated.confidence,
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };
  }

  async transformText(input: TransformInput): Promise<TransformationResult> {
    if (input.text.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Text to transform cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildRewritingMessages(input.text, input.action, input.language ?? 'auto');

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: REWRITING_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.text.length),
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateRewritingResponse(rawContent, input.text, input.action);
    return {
      requestId: input.requestId,
      originalText: input.text,
      transformedText: validated.transformedText,
      action: input.action,
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };
  }

  async translateText(input: TranslationInput): Promise<TranslateResponse> {
    if (input.text.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Text to translate cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildTranslationMessages(
      input.text,
      input.sourceLanguage,
      input.targetLanguage,
    );

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: TRANSLATION_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.text.length),
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateTranslationResponse(
      rawContent,
      input.sourceLanguage,
      input.targetLanguage,
    );
    return {
      requestId: input.requestId,
      originalText: input.text,
      translatedText: validated.translatedText,
      sourceLanguage: input.sourceLanguage,
      targetLanguage: input.targetLanguage,
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };
  }

  async improveText(input: ImprovementInput): Promise<ImproveResponse> {
    if (input.text.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Text to improve cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildImprovementMessages(input.text, input.language);

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: IMPROVEMENT_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.text.length),
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateImprovementResponse(rawContent, input.language);
    return {
      requestId: input.requestId,
      originalText: input.text,
      improvedText: validated.improvedText,
      language: input.language,
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };
  }

  async summarizeText(input: SummarizeInput): Promise<ImproveResponse> {
    if (input.text.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Text to summarize cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildSummarizeMessages(input.text);

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: SUMMARIZE_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.text.length),
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateSummarizeResponse(rawContent);
    return {
      requestId: input.requestId,
      originalText: input.text,
      improvedText: validated.summary,
      language: 'en', // Summarize output language matches source
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };
  }

  async explainText(input: ExplainInput): Promise<ImproveResponse> {
    if (input.text.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Text to explain cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildExplainMessages(input.text);

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: EXPLAIN_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.text.length),
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateExplainResponse(rawContent);
    return {
      requestId: input.requestId,
      originalText: input.text,
      improvedText: validated.explanation,
      language: 'en', // Explain output language matches source
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };
  }

  async rewriteText(input: RewriteInput): Promise<ImproveResponse> {
    if (input.text.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Text to rewrite cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildRewriteMessages(input.text, input.variant);

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: REWRITE_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.text.length),
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateRewriteResponse(rawContent);
    return {
      requestId: input.requestId,
      originalText: input.text,
      improvedText: validated.rewrittenText,
      language: 'en', // Rewrite output language matches source
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };
  }

  async customPrompt(input: CustomPromptInput): Promise<ImproveResponse> {
    if (input.instruction.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Custom prompt instruction cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildCustomPromptMessages(input.instruction, input.contextText);

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking ? true : false,
      format: CUSTOM_PROMPT_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(
          (input.instruction.length + (input.contextText?.length ?? 0)) * 1.5,
        ),
      },
      messages,
    };

    const startedAt = Date.now();
    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateCustomPromptResponse(rawContent);
    return {
      requestId: input.requestId,
      originalText: input.contextText ?? '',
      improvedText: validated.response,
      language: 'en',
      model:
        typeof response.model === 'string' && response.model.length > 0 ? response.model : model,
      durationMs: Date.now() - startedAt,
    };
  }

  async generateEmailDraft(input: GenerateEmailInput): Promise<EmailDraftResult> {
    if (input.notes.trim().length === 0) {
      throw new OllamaClientError('INVALID_INPUT', 'Email notes cannot be empty.');
    }

    const model = input.model?.trim() || this.config.model;
    if (model.length === 0) {
      throw new OllamaClientError('MODEL_NOT_FOUND', 'No Ollama model configured.');
    }

    const messages = buildEmailDraftMessages(input.notes, input.tone, input.language ?? 'auto');

    const payload = {
      model,
      stream: false,
      think: !this.config.disableThinking,
      format: EMAIL_DRAFT_RESPONSE_SCHEMA,
      keep_alive: this.config.keepAlive,
      options: {
        temperature: this.config.temperature,
        num_ctx: this.config.numCtx,
        num_predict: computeNumPredict(input.notes.length * 4),
      },
      messages,
    };

    const response = await this.requestJson<OllamaChatResponse>(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      input.signal,
    );

    if (typeof response.error === 'string' && response.error.length > 0) {
      throw new OllamaClientError('HTTP_ERROR', response.error, { retryable: false });
    }

    const rawContent = response.message?.content;
    if (typeof rawContent !== 'string') {
      throw new OllamaClientError(
        'INVALID_RESPONSE',
        'Ollama /api/chat response did not include message.content.',
        { retryable: true },
      );
    }

    const validated = validateEmailDraftResponse(rawContent);
    return { requestId: input.requestId, subject: validated.subject, body: validated.body };
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit,
    externalSignal?: AbortSignal,
  ): Promise<T> {
    const provider = this.config.provider ?? 'ollama';
    const openAiCompatible = provider !== 'ollama';
    const apiRoot = this.config.endpoint.endsWith('/v1')
      ? this.config.endpoint
      : `${this.config.endpoint}/v1`;
    let requestPath = path;
    if (openAiCompatible) {
      requestPath = path === '/api/tags' ? '/models' : '/chat/completions';
    }
    const url = openAiCompatible
      ? `${apiRoot}${requestPath}`
      : `${this.config.endpoint}${path}`;
    let requestInit = init;

    if (openAiCompatible && path === '/api/chat' && typeof init.body === 'string') {
      const ollamaPayload = JSON.parse(init.body) as {
        model?: string;
        messages?: OllamaChatMessage[];
        format?: unknown;
        options?: { temperature?: number; num_predict?: number };
      };
      const schema = ollamaPayload.format;
      const responseFormat = schema && typeof schema === 'object'
        ? {
            type: 'json_schema',
            json_schema: {
              name: 'local_writer_response',
              strict: true,
              schema,
            },
          }
        : undefined;
      requestInit = {
        ...init,
        body: JSON.stringify({
          model: ollamaPayload.model,
          messages: ollamaPayload.messages,
          stream: false,
          ...(ollamaPayload.options?.temperature !== undefined
            ? { temperature: ollamaPayload.options.temperature }
            : {}),
          ...(ollamaPayload.options?.num_predict !== undefined
            ? { max_tokens: ollamaPayload.options.num_predict }
            : {}),
          ...(responseFormat ? { response_format: responseFormat } : {}),
        }),
      };
    }
    const { signal, didTimeout, cleanup } = createRequestSignal(
      this.config.timeoutMs,
      externalSignal,
    );

    let response: Response;
    try {
      try {
        response = await this.fetchFn(url, { ...requestInit, signal });
      } catch (cause) {
        if (didTimeout()) {
          throw new OllamaClientError(
            'TIMEOUT',
            `Inference request to ${this.config.endpoint}${path} timed out after ${String(this.config.timeoutMs)}ms.`,
            { retryable: true, cause },
          );
        }
        if (externalSignal?.aborted || (cause instanceof Error && cause.name === 'AbortError')) {
          throw new OllamaClientError('ABORTED', 'Inference request was cancelled.', {
            retryable: false,
            cause,
          });
        }
        throw new OllamaClientError(
          'CONNECTION_FAILED',
          `Could not connect to the selected inference backend at ${this.config.endpoint}. Ensure the server is running and its local API is enabled.`,
          { retryable: true, cause },
        );
      }

      if (!response.ok) {
        throw await this.buildHttpError(response);
      }

      try {
        const json = await response.json() as Record<string, unknown>;
        if (openAiCompatible && path === '/api/tags') {
          const entries = Array.isArray(json['data']) ? json['data'] : [];
          return {
            models: entries.flatMap((entry) => {
              if (!entry || typeof entry !== 'object') {
                return [];
              }
              const id = (entry as Record<string, unknown>)['id'];
              if (typeof id !== 'string' || id.length === 0) {
                return [];
              }
              return [{ name: id, model: id, size: 0 }];
            }),
          } as T;
        }
        if (openAiCompatible && path === '/api/chat') {
          const choices = Array.isArray(json['choices']) ? json['choices'] : [];
          const first = choices[0] && typeof choices[0] === 'object'
            ? choices[0] as Record<string, unknown>
            : {};
          const message = first['message'] && typeof first['message'] === 'object'
            ? first['message'] as Record<string, unknown>
            : {};
          const content = message['content'];
          let normalizedContent: string | undefined;
          if (typeof content === 'string') {
            normalizedContent = content;
          } else if (Array.isArray(content)) {
            normalizedContent = content.map((part) => {
              if (!part || typeof part !== 'object') {
                return '';
              }
              const text = (part as Record<string, unknown>)['text'];
              return typeof text === 'string' ? text : '';
            }).join('');
          }
          const error = json['error'] && typeof json['error'] === 'object'
            ? (json['error'] as Record<string, unknown>)['message']
            : json['error'];
          return {
            model: typeof json['model'] === 'string' ? json['model'] : undefined,
            message: { content: normalizedContent },
            ...(typeof error === 'string' ? { error } : {}),
          } as T;
        }
        return json as T;
      } catch (cause) {
        throw new OllamaClientError(
          'INVALID_RESPONSE',
          `The selected inference backend returned invalid JSON from ${path}.`,
          { retryable: true, status: response.status, cause },
        );
      }
    } finally {
      cleanup();
    }
  }

  private async buildHttpError(response: Response): Promise<OllamaClientError> {
    let errorDetail = '';
    try {
      const bodyText = await response.text();
      if (bodyText.trim().length > 0) {
        try {
          const parsed = JSON.parse(bodyText) as { error?: unknown };
          errorDetail = typeof parsed.error === 'string' ? parsed.error : bodyText.trim();
        } catch {
          errorDetail = bodyText.trim();
        }
      }
    } catch {
      errorDetail = '';
    }

    if (response.status === 403 && (this.config.provider ?? 'ollama') === 'ollama') {
      return new OllamaClientError(
        'ORIGIN_FORBIDDEN',
        'Ollama rejected the extension origin (HTTP 403). Configure OLLAMA_ORIGINS="chrome-extension://*" and restart Ollama.',
        { retryable: false, status: 403 },
      );
    }

    if (response.status === 404) {
      return new OllamaClientError(
        'MODEL_NOT_FOUND',
        errorDetail || 'The requested inference endpoint or model was not found (HTTP 404).',
        { retryable: false, status: 404 },
      );
    }

    const retryable = response.status >= 500 || response.status === 429;
    const detailSuffix = errorDetail.length > 0 ? `: ${errorDetail}` : '';
    return new OllamaClientError(
      'HTTP_ERROR',
      `Inference backend request failed with HTTP ${String(response.status)}${detailSuffix}`,
      { retryable, status: response.status },
    );
  }
}
