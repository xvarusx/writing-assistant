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
import type { EditableFieldElement } from '../field-detector.ts';
import { isEligibleField } from '../field-detector.ts';
import { getChromeApi } from '../../shared/storage.ts';
import { mergeExtensionSettings } from '../../shared/storage.ts';
import { sanitizePersonalDictionary } from '../../shared/dictionary.ts';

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
    const target = e.target as HTMLElement;
    if (target) {
      const field = target.closest('input, textarea, [contenteditable]') as EditableFieldElement | null;
      if (field) {
        // Check eligibility
        if (isEligibleField(field, { excludedSelectors: config.settings.excludedSelectors })) {
          controller.onFocusIn(field);
        }
      }
    }
  };

  const focusOutHandler = () => {
    controller.onFocusOut();
  };

  const inputHandler = (e: Event) => {
    const target = e.target as HTMLElement;
    if (target) {
      const field = target.closest('input, textarea, [contenteditable]') as EditableFieldElement | null;
      if (field) {
        controller.onInput(field);
      }
    }
  };

  document.addEventListener('focusin', focusInHandler, true);
  document.addEventListener('focusout', focusOutHandler, true);
  document.addEventListener('input', inputHandler, true);

  // Context menu handler
  const contextMenuHandler = createContextMenuHandler(
    () => ({
      currentSession: (controller as any).currentSession,
      enabled: (controller as any).enabled,
      checkerAvailable: (controller as any).checkerAvailable,
    }),
    (clientX: number, clientY: number) => controller.openMenu(clientX, clientY),
  );
  document.addEventListener('contextmenu', contextMenuHandler, true);

  // Storage change listener
  const chromeApi = getChromeApi();
  let storageListener:
    | ((
        changes: {
          settings?: { newValue: unknown };
          personalDictionary?: { newValue: unknown };
        },
        area: string,
      ) => void)
    | null = null;
  if (chromeApi?.storage?.onChanged) {
    storageListener = (changes, areaName) => {
      if (areaName !== 'local') return;
      if (changes.settings) {
        const nextSettings = mergeExtensionSettings(changes.settings.newValue);
        controller.updateConfig(nextSettings);
      }
      if (changes.personalDictionary) {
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
    if (storageListener && chromeApi?.storage?.onChanged) {
      chromeApi.storage.onChanged.removeListener(storageListener);
    }
    controller.destroy();
  };

  return { controller, cleanup };
}