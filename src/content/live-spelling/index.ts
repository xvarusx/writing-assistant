/**
 * Live Spelling public API.
 */

export { LiveSpellingController } from './controller.ts';
export { InputRenderer } from './renderer-input.ts';
export { ContentEditableRenderer } from './renderer-ce.ts';
export { CorrectionMenu, createContextMenuHandler } from './menu.ts';
export { applyCorrection, verifySnapshot, computeNextText } from './replacement.ts';

import { LiveSpellingController } from './controller.ts';
import { createContextMenuHandler } from './menu.ts';
import type { ExtensionSettings } from '../../shared/types.ts';
import { DEFAULT_SETTINGS } from '../../shared/default.ts';
import type { GetSettingsResponse } from '../../shared/messages.ts';
import { isEligibleField, isSupportedElement } from '../field-detector.ts';
import { getChromeApi } from '../../lib/runtime.ts';
import { sanitizePersonalDictionary } from '../../shared/dictionary.ts';

async function readSettings(): Promise<ExtensionSettings> {
  const chromeApi = getChromeApi();
  if (!chromeApi?.runtime.sendMessage) {
    return DEFAULT_SETTINGS;
  }
  try {
    const response = await chromeApi.runtime.sendMessage<
      { type: 'GET_SETTINGS' },
      GetSettingsResponse
    >({ type: 'GET_SETTINGS' });
    return response.ok ? response.data : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * Initialize live spelling for the current page.
 * Returns a cleanup function.
 */
export function initLiveSpelling(config: {
  settings: ExtensionSettings;
  hostname: string;
  dictionary?: readonly string[];
}): { controller: LiveSpellingController; cleanup: () => void } {
  const controller = new LiveSpellingController({
    settings: config.settings,
    hostname: config.hostname,
    dictionary: config.dictionary ?? [],
  });

  // Set up focus listeners
  const focusInHandler = (e: FocusEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const field = target.closest('input, textarea, [contenteditable]');
    if (!field || !isSupportedElement(field)) return;
    if (isEligibleField(field, { excludedSelectors: config.settings.excludedSelectors })) {
      controller.onFocusIn(field);
    }
  };

  const focusOutHandler = () => {
    controller.onFocusOut();
  };

  const inputHandler = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const field = target.closest('input, textarea, [contenteditable]');
    if (!field || !isSupportedElement(field)) return;
    controller.onInput(field);
  };

  document.addEventListener('focusin', focusInHandler, true);
  document.addEventListener('focusout', focusOutHandler, true);
  document.addEventListener('input', inputHandler, true);

  // Context menu handler
  const contextMenuHandler = createContextMenuHandler(
    () => ({
      currentSession: controller.currentSession,
      enabled: controller.enabled,
      checkerAvailable: controller.checkerAvailable,
    }),
    (clientX: number, clientY: number) => controller.openMenu(clientX, clientY),
  );
  document.addEventListener('contextmenu', contextMenuHandler, true);

  // Storage change listener
  const chromeApi = getChromeApi();
  let storageListener:
    | ((
        changes: {
          'settings.sync'?: { newValue: unknown };
          'settings.local'?: { newValue: unknown };
          personalDictionary?: { newValue: unknown };
        },
        area: string,
      ) => void)
    | null = null;
  if (chromeApi?.storage.onChanged) {
    storageListener = (changes, areaName) => {
      const settingsChanged =
        (areaName === 'sync' && changes['settings.sync'] !== undefined) ||
        (areaName === 'local' && changes['settings.local'] !== undefined);
      if (settingsChanged) {
        void readSettings().then((nextSettings) => {
          controller.updateConfig(nextSettings);
        });
      }
      if (areaName === 'local' && changes.personalDictionary) {
        controller.updateDictionary(
          sanitizePersonalDictionary(changes.personalDictionary.newValue),
        );
      }
    };
    chromeApi.storage.onChanged.addListener(storageListener);
  }

  const cleanup = () => {
    document.removeEventListener('focusin', focusInHandler, true);
    document.removeEventListener('focusout', focusOutHandler, true);
    document.removeEventListener('input', inputHandler, true);
    document.removeEventListener('contextmenu', contextMenuHandler, true);
    if (storageListener && chromeApi?.storage.onChanged) {
      chromeApi.storage.onChanged.removeListener(storageListener);
    }
    controller.destroy();
  };

  return { controller, cleanup };
}
