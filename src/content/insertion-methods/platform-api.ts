import type { InsertionMethod } from '../../shared/insertion/types.ts';
import { insertIntoInputLike } from './dom-manipulation.ts';
import { isInputLikeElement } from './selection.ts';

/**
 * Method 3: the native `HTMLInputElement`/`HTMLTextAreaElement` editing API.
 * `setRangeText()` does not touch the browser undo stack the way `execCommand`
 * does, but it is reliable when the command is unavailable or blocked.
 *
 * No platform currently exposes a scriptable rich-text API, so `PLATFORM_API`
 * is intentionally not implemented as a separate method.
 */
export function createInsertTextApiMethod(priority = 3): InsertionMethod {
  return {
    type: 'INSERT_TEXT_API',
    priority,
    applicable: (context) =>
      context.element.isConnected && isInputLikeElement(context.element),
    execute: (context) => {
      if (!context.element.isConnected) {
        return Promise.resolve({ success: false, error: 'EDITOR_DETACHED' });
      }
      try {
        return Promise.resolve(insertIntoInputLike(context));
      } catch (error) {
        return Promise.resolve({
          success: false,
          error: error instanceof Error ? error.message : 'INSERTION_METHOD_FAILED',
        });
      }
    },
  };
}
