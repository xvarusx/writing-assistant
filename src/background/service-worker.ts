import { preservesProtectedTokens } from '../shared/dictionary.ts';
import { hostnameFromUrl, isDomainExcluded } from '../shared/domains.ts';
import { isValidLanguageCode } from '../shared/languages.ts';
import { OllamaClientError, serializeError } from '../shared/errors.ts';
import {
  isExtensionMessage,
  isOpenEmailComposerMessage,
  type ExtensionMessage,
  type ExtensionResponse,
} from '../shared/messages.ts';
import {
  getChromeApi,
  loadSettingsFromStorage,
  mergeExtensionSettings,
} from '../shared/storage.ts';
import type {
  CorrectionInput,
  ExtensionSettings,
  OllamaClientConfig,
  TranslationSettings,
  AutoCorrectionSettings,
} from '../shared/types.ts';
import { OllamaClient } from './ollama-client.ts';
import { createSpellHandler, loadPersonalDictionary } from './spell-service.ts';

export interface ServiceWorkerDependencies {
  getSettings: () => Promise<ExtensionSettings>;
  createClient: (config: Partial<OllamaClientConfig>) => OllamaClient;
  saveSettings?: (settings: ExtensionSettings) => Promise<void>;
  openComposerPopup?: () => Promise<void>;
}

function openComposerPopup(): Promise<void> {
  const chromeApi = getChromeApi();
  if (!chromeApi) {
    return Promise.reject(
      new OllamaClientError(
        'CONNECTION_FAILED',
        'This browser cannot open the email composer popup.',
      ),
    );
  }
  return chromeApi.action.openPopup();
}

/**
 * Minimal shape of `chrome.runtime.MessageSender` used to namespace requests.
 * Request IDs restart at 1 in every content script, popup and options page, so
 * a single global map keyed by `requestId` made independent requests abort each
 * other.
 */
function senderScope(sender: chrome.runtime.MessageSender | undefined): string {
  if (!sender) {
    return 'unknown';
  }
  if (sender.documentId) {
    return `doc:${sender.documentId}`;
  }
  const tabId = sender.tab?.id;
  if (tabId !== undefined) {
    return `tab:${String(tabId)}:${String(sender.frameId ?? 0)}`;
  }
  return sender.url ? `url:${sender.url}` : 'extension';
}

/**
 * Builds the abort map key for a request. The operation kind is part of the key
 * so that parallel requests sharing one `requestId` (translation + improvement)
 * do not abort each other.
 */
function requestKey(
  sender: chrome.runtime.MessageSender | undefined,
  requestId: number,
  kind?: string,
): string {
  const base = `${senderScope(sender)}:${String(requestId)}`;
  return kind ? `${base}:${kind}` : base;
}

function buildClientConfig(
  settings: ExtensionSettings,
  overrides?: { endpoint?: string; model?: string },
): Partial<OllamaClientConfig> {
  return {
    endpoint: overrides?.endpoint ?? settings.ollamaEndpoint,
    model: overrides?.model ?? settings.model,
    temperature: settings.temperature,
    numCtx: settings.numCtx,
    timeoutMs: settings.requestTimeoutMs,
    keepAlive: settings.keepAlive,
    disableThinking: true,
  };
}

async function persistSettings(settings: ExtensionSettings): Promise<void> {
  const chromeApi = getChromeApi();
  if (!chromeApi?.storage.local) {
    return;
  }
  await chromeApi.storage.local.set({ settings });
}

async function saveSettingsToSync(settings: ExtensionSettings): Promise<void> {
  const chromeApi = getChromeApi();
  if (!chromeApi?.storage.sync) {
    return;
  }
  await chromeApi.storage.sync.set({ settings });
}

function mergeTranslationSettings(
  current: TranslationSettings,
  patch: Partial<TranslationSettings>,
): TranslationSettings {
  return {
    ...current,
    ...patch,
    recentlyUsedTargets: patch.recentlyUsedTargets ?? current.recentlyUsedTargets,
    perSiteOverrides: patch.perSiteOverrides ?? current.perSiteOverrides,
  };
}

function mergeAutoCorrectionSettings(
  current: AutoCorrectionSettings,
  patch: Partial<AutoCorrectionSettings>,
): AutoCorrectionSettings {
  return {
    ...current,
    ...patch,
    ignoreList: patch.ignoreList ?? current.ignoreList,
    perSiteDisabled: patch.perSiteDisabled ?? current.perSiteDisabled,
    perLanguageEnabled: patch.perLanguageEnabled ?? current.perLanguageEnabled,
  };
}

function invalidMessage(): ExtensionResponse<never> {
  return {
    ok: false,
    error: new OllamaClientError('INVALID_MESSAGE', 'Malformed extension message.').toJSON(),
  };
}

function pageHostname(sender: chrome.runtime.MessageSender | undefined): string | null {
  return hostnameFromUrl(sender?.url ?? sender?.tab?.url);
}

function domainExcludedResponse(
  settings: ExtensionSettings,
  sender: chrome.runtime.MessageSender | undefined,
): ExtensionResponse<never> | null {
  const hostname = pageHostname(sender);
  if (hostname === null || !isDomainExcluded(hostname, settings.excludedDomains)) {
    return null;
  }
  return {
    ok: false,
    error: new OllamaClientError(
      'DOMAIN_EXCLUDED',
      'Local Writer is disabled on this site.',
    ).toJSON(),
  };
}

function modelForTranslation(settings: ExtensionSettings, override: string | undefined): string {
  const trimmedOverride = override?.trim();
  return trimmedOverride !== undefined && trimmedOverride.length > 0
    ? trimmedOverride
    : settings.translationModel;
}

export function createExtensionMessageProcessor(deps: ServiceWorkerDependencies) {
  const activeRequests = new Map<string, AbortController>();

  // FR-005 requires a single in-flight inference. A promise chain serializes
  // corrections, rewrites and email drafts instead of letting them compete for
  // the same local model (which causes VRAM thrashing and timeouts).
  let inferenceQueue: Promise<unknown> = Promise.resolve();
  function runExclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = inferenceQueue.then(task, task);
    inferenceQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function processMessage(
    rawMessage: unknown,
    sender?: chrome.runtime.MessageSender,
  ): Promise<ExtensionResponse<unknown>> {
    if (isOpenEmailComposerMessage(rawMessage)) {
      try {
        await (deps.openComposerPopup ?? openComposerPopup)();
        return { ok: true, data: { opened: true } };
      } catch (error) {
        return { ok: false, error: serializeError(error) };
      }
    }

    if (!isExtensionMessage(rawMessage)) {
      return invalidMessage();
    }

    const message: ExtensionMessage = rawMessage;

    try {
      switch (message.type) {
        case 'PING':
          return { ok: true, data: { alive: true } };

        case 'CHECK_CONNECTION': {
          const settings = await deps.getSettings();
          const overrides: { endpoint?: string; model?: string } = {};
          if (message.endpoint !== undefined) {
            overrides.endpoint = message.endpoint;
          }
          if (message.model !== undefined) {
            overrides.model = message.model;
          }
          const client = deps.createClient(buildClientConfig(settings, overrides));
          const status = await client.checkConnection();
          return { ok: true, data: status };
        }

        case 'CORRECT_TEXT': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const overrides: { model?: string } = {};
          if (message.model !== undefined) {
            overrides.model = message.model;
          }
          const client = deps.createClient(buildClientConfig(settings, overrides));

          const key = requestKey(sender, message.requestId, 'correct');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const input: CorrectionInput = {
              text: message.text,
              requestId: message.requestId,
              signal: controller.signal,
            };
            if (message.language !== undefined) {
              input.language = message.language;
            }
            if (message.model !== undefined) {
              input.model = message.model;
            }

            const result = await runExclusive(() => client.correctText(input));
            const dictionary = await loadPersonalDictionary();
            if (
              result.changed &&
              !preservesProtectedTokens(message.text, result.correctedText, dictionary)
            ) {
              return {
                ok: true,
                data: {
                  ...result,
                  correctedText: message.text,
                  changed: false,
                },
              };
            }
            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'TRANSFORM_TEXT': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(
            buildClientConfig(
              settings,
              message.model !== undefined ? { model: message.model } : undefined,
            ),
          );

          const key = requestKey(sender, message.requestId, 'transform');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const result = await runExclusive(() =>
              client.transformText({
                requestId: message.requestId,
                text: message.text,
                action: message.action,
                signal: controller.signal,
                ...(message.language !== undefined ? { language: message.language } : {}),
                ...(message.model !== undefined ? { model: message.model } : {}),
              }),
            );
            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'TRANSLATE_TEXT': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(
            buildClientConfig(settings, {
              model: modelForTranslation(settings, message.model),
            }),
          );

          const key = requestKey(sender, message.requestId, 'translate');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const result = await runExclusive(() =>
              client.translateText({
                requestId: message.requestId,
                text: message.text,
                sourceLanguage: message.sourceLanguage,
                targetLanguage: message.targetLanguage,
                signal: controller.signal,
                ...(message.model !== undefined ? { model: message.model } : {}),
              }),
            );
            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'CORRECT_WORD': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(buildClientConfig(settings));

          const key = requestKey(sender, message.requestId, 'correct_word');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            // Extract word data from message
            const wordData = message.word;
            const result = await runExclusive(() =>
              client.correctWord({
                word: wordData,
                ...(message.model !== undefined ? { model: message.model } : {}),
                signal: controller.signal,
              }),
            );

            // Apply ignore list filter
            if (
              result.changed &&
              settings.autoCorrectionSettings.ignoreList.includes(
                result.correctedText.toLowerCase(),
              )
            ) {
              return {
                ok: true,
                data: { ...result, changed: false, correctedText: wordData.text },
              };
            }

            // Apply per-language enablement check
            const langCode = wordData.language;
            if (
              isValidLanguageCode(langCode) &&
              !settings.autoCorrectionSettings.perLanguageEnabled[langCode]
            ) {
              return {
                ok: true,
                data: { ...result, changed: false, correctedText: wordData.text },
              };
            }

            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'IMPROVE_TEXT': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(buildClientConfig(settings));

          const key = requestKey(sender, message.requestId, 'improve');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const result = await runExclusive(() =>
              client.improveText({
                requestId: message.requestId,
                text: message.text,
                language: message.language,
                signal: controller.signal,
                ...(message.model !== undefined ? { model: message.model } : {}),
              }),
            );
            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'SUMMARIZE_TEXT': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(buildClientConfig(settings));

          const key = requestKey(sender, message.requestId, 'summarize');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const result = await runExclusive(() =>
              client.summarizeText({
                requestId: message.requestId,
                text: message.text,
                signal: controller.signal,
              }),
            );
            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'EXPLAIN_TEXT': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(buildClientConfig(settings));

          const key = requestKey(sender, message.requestId, 'explain');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const result = await runExclusive(() =>
              client.explainText({
                requestId: message.requestId,
                text: message.text,
                signal: controller.signal,
              }),
            );
            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'REWRITE_TEXT': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(buildClientConfig(settings));

          const key = requestKey(sender, message.requestId, 'rewrite');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const result = await runExclusive(() =>
              client.rewriteText({
                requestId: message.requestId,
                text: message.text,
                variant: message.variant,
                signal: controller.signal,
              }),
            );
            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'CUSTOM_PROMPT': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(buildClientConfig(settings));

          const key = requestKey(sender, message.requestId, 'custom_prompt');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const result = await runExclusive(() =>
              client.customPrompt({
                requestId: message.requestId,
                instruction: message.instruction,
                ...(message.contextText !== undefined ? { contextText: message.contextText } : {}),
                signal: controller.signal,
              }),
            );
            return { ok: true, data: result };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'ABORT_REQUEST':
        case 'CANCEL_REQUEST': {
          // One requestId may back several parallel operations (e.g. translation
          // + improvement), so cancel every kind registered under it.
          const prefix = `${requestKey(sender, message.requestId)}:`;
          let cancelled = false;
          for (const [key, controller] of activeRequests) {
            if (key.startsWith(prefix)) {
              controller.abort();
              activeRequests.delete(key);
              cancelled = true;
            }
          }
          return { ok: true, data: { cancelled } };
        }

        case 'GET_SETTINGS': {
          const settings = await deps.getSettings();
          return { ok: true, data: settings };
        }

        case 'UPDATE_SETTINGS': {
          const current = await deps.getSettings();
          const updated = mergeExtensionSettings({
            ...current,
            ...message.settings,
          });
          if (deps.saveSettings) {
            await deps.saveSettings(updated);
          } else {
            await persistSettings(updated);
          }
          return { ok: true, data: updated };
        }

        case 'GET_TRANSLATION_SETTINGS': {
          const settings = await deps.getSettings();
          return { ok: true, data: settings.translationSettings };
        }

        case 'UPDATE_TRANSLATION_SETTINGS': {
          const current = await deps.getSettings();
          const updatedTranslationSettings = mergeTranslationSettings(
            current.translationSettings,
            message.settings,
          );
          const updated = {
            ...current,
            translationSettings: updatedTranslationSettings,
          };
          if (deps.saveSettings) {
            await deps.saveSettings(updated);
          } else {
            await persistSettings(updated);
          }
          // Broadcast to all tabs via storage.onChanged
          await saveSettingsToSync(updated);
          return { ok: true, data: updatedTranslationSettings };
        }

        case 'GET_AUTO_CORRECTION_SETTINGS': {
          const settings = await deps.getSettings();
          return { ok: true, data: settings.autoCorrectionSettings };
        }

        case 'UPDATE_AUTO_CORRECTION_SETTINGS': {
          const current = await deps.getSettings();
          const updatedAutoCorrectionSettings = mergeAutoCorrectionSettings(
            current.autoCorrectionSettings,
            message.settings,
          );
          const updated = {
            ...current,
            autoCorrectionSettings: updatedAutoCorrectionSettings,
          };
          if (deps.saveSettings) {
            await deps.saveSettings(updated);
          } else {
            await persistSettings(updated);
          }
          // Broadcast to all tabs via storage.onChanged
          await saveSettingsToSync(updated);
          return { ok: true, data: updatedAutoCorrectionSettings };
        }

        case 'SET_SITE_CORRECTION_DISABLED': {
          const current = await deps.getSettings();
          const msg = message as { hostname: string; disabled: boolean };
          const normalizedHostname = msg.hostname.toLowerCase();
          const siteOverrides = { ...current.autoCorrectionSettings.perSiteDisabled };
          if (msg.disabled) {
            siteOverrides[normalizedHostname] = true;
          } else {
            const { [normalizedHostname]: _, ...rest } = siteOverrides;
            Object.assign(siteOverrides, rest);
          }
          const updatedAutoCorrectionSettings = {
            ...current.autoCorrectionSettings,
            perSiteDisabled: siteOverrides,
          };
          const updated = {
            ...current,
            autoCorrectionSettings: updatedAutoCorrectionSettings,
          };
          if (deps.saveSettings) {
            await deps.saveSettings(updated);
          } else {
            await persistSettings(updated);
          }
          await saveSettingsToSync(updated);
          return { ok: true, data: { success: true } };
        }

        case 'GENERATE_EMAIL': {
          const settings = await deps.getSettings();
          const excluded = domainExcludedResponse(settings, sender);
          if (excluded !== null) {
            return excluded;
          }
          const client = deps.createClient(buildClientConfig(settings));

          const key = requestKey(sender, message.requestId, 'email');
          const previous = activeRequests.get(key);
          if (previous) {
            previous.abort();
          }

          const controller = new AbortController();
          activeRequests.set(key, controller);

          try {
            const draft = await runExclusive(() =>
              client.generateEmailDraft({
                requestId: message.requestId,
                notes: message.notes,
                tone: message.tone,
                ...(message.language !== undefined ? { language: message.language } : {}),
                signal: controller.signal,
              }),
            );
            return { ok: true, data: draft };
          } finally {
            if (activeRequests.get(key) === controller) {
              activeRequests.delete(key);
            }
          }
        }

        case 'INSERT_EMAIL_DRAFT':
          // This message is consumed by the content script, not the background worker.
          return invalidMessage();

        // Live spelling messages
        case 'SPELL_CHECK':
          return spellHandler.handleSpellCheck(message) as unknown as ExtensionResponse<unknown>;

        case 'SPELL_SUGGEST':
          return spellHandler.handleSpellSuggest(message) as unknown as ExtensionResponse<unknown>;

        case 'SPELL_RESET':
          return spellHandler.handleSpellReset(message) as unknown as ExtensionResponse<unknown>;

        case 'GET_DICTIONARY':
          return spellHandler.handleGetDictionary(message) as unknown as ExtensionResponse<unknown>;

        case 'ADD_DICTIONARY_WORD':
          return spellHandler.handleAddDictionaryWord(
            message,
          ) as unknown as ExtensionResponse<unknown>;

        case 'REMOVE_DICTIONARY_WORD':
          return spellHandler.handleRemoveDictionaryWord(
            message,
          ) as unknown as ExtensionResponse<unknown>;
      }
    } catch (error) {
      return { ok: false, error: serializeError(error) };
    }

    return invalidMessage();
  }

  return {
    processMessage,
    getActiveRequestCount: () => activeRequests.size,
  };
}

const spellHandler = createSpellHandler();

const defaultProcessor = createExtensionMessageProcessor({
  getSettings: loadSettingsFromStorage,
  createClient: (config) => new OllamaClient(config),
});

const runtimeChrome = getChromeApi();
if (runtimeChrome) {
  runtimeChrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    void defaultProcessor.processMessage(message, sender).then((response) => {
      sendResponse(response);
    });
    return true;
  });
}
