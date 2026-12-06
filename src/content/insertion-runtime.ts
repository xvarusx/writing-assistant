import type { ExtensionSettings } from '../shared/types.ts';
import type { EditorInfo } from '../shared/insertion/types.ts';
import { detectPlatform } from './platform-detector.ts';
import { FrameRegistry } from './frame-registry.ts';
import { FrameCommunication } from './frame-communication.ts';
import { InsertionController } from './insertion-controller.ts';
import { InputObserver } from './input-observer.ts';
import type { InsertionTargetSnapshot } from './input-observer.ts';
import { generateFrameId } from './frame-registry.ts';
import { showClipboardToast } from './insertion-methods/clipboard-fallback.ts';

export interface InsertionRuntimeOptions {
  settings: ExtensionSettings;
  onClipboardMessage?: (message: string) => void;
}

export interface InsertionRuntime {
  controller: InsertionController;
  updateConfig(settings: ExtensionSettings): void;
  stop(): void;
}

function editorInfoOf(target: InsertionTargetSnapshot | null): EditorInfo | null {
  if (!target) {
    return null;
  }
  const element = target.element;
  return {
    tagName: element.tagName.toLowerCase(),
    className: element.className,
    isContentEditable: element.isContentEditable,
  };
}

/**
 * Sets up the insertion pipeline for the current frame.
 *
 * Every frame (top window, same-origin iframe, cross-origin iframe, pop-out)
 * runs this: iframes announce themselves to their parent and answer focus
 * queries, while the top frame routes an insertion request to the frame that
 * most recently held a focused editor.
 */
export function initInsertionRuntime(options: InsertionRuntimeOptions): InsertionRuntime {
  let currentSettings = options.settings;
  const isTopFrame = window.top === window;
  const frameId = generateFrameId();
  const platform = detectPlatform(window.location.hostname);
  const registry = new FrameRegistry();

  const observer = new InputObserver({
    enabled: true,
    hostname: window.location.hostname,
    excludedDomains: [],
    excludedSelectors: currentSettings.excludedSelectors,
    trackInsertionTarget: true,
  });

  const notifyClipboard = (message: string): void => {
    if (!currentSettings.webmailInsertionFallbackNotify) {
      return;
    }
    if (options.onClipboardMessage) {
      options.onClipboardMessage(message);
      return;
    }
    showClipboardToast(document, message);
  };

  const communication: FrameCommunication = new FrameCommunication({
    window,
    document,
    registry,
    selfFrameId: frameId,
    isTopFrame,
    getActiveTarget: () => observer.getInsertionTarget(),
    onInsertText: (payload) => {
      if (!controller) {
        return Promise.resolve({
          success: false,
          frameId,
          platform: platform?.name ?? 'unknown',
          error: 'INSERTION_NOT_READY',
          clipboardFallback: false,
          timestamp: Date.now(),
        });
      }
      return controller.insertInActiveEditor(payload.text, payload.html);
    },
    onClipboardFallback: notifyClipboard,
  });

  let controller: InsertionController | null = null;
  controller = new InsertionController({
    window,
    document,
    registry,
    communication,
    selfFrameId: frameId,
    getActiveTarget: () => observer.getInsertionTarget(),
    notifyClipboard,
    platform,
    isEnabled: () => currentSettings.webmailInsertionEnabled,
  });

  observer.start();
  communication.start();

  if (!isTopFrame) {
    communication.sendFrameReady({
      frameId,
      url: window.location.href,
      origin: window.location.origin,
      platform: platform?.name ?? null,
      editorInfo: editorInfoOf(observer.getInsertionTarget()),
      isPopOut: false,
      lastFocused: Date.now(),
      focused: observer.getInsertionTarget() !== null,
    });
  }

  const handlePageHide = (): void => {
    stop();
  };

  const stop = (): void => {
    window.removeEventListener('pagehide', handlePageHide);
    observer.stop();
    communication.stop();
    registry.clear();
  };

  window.addEventListener('pagehide', handlePageHide);

  return {
    controller,
    updateConfig(nextSettings: ExtensionSettings): void {
      currentSettings = nextSettings;
      observer.updateConfig({ excludedSelectors: nextSettings.excludedSelectors });
    },
    stop,
  };
}

