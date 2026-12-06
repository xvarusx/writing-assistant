import type { InsertionMethod } from '../../shared/insertion/types.ts';
import { readFieldText } from '../field-text.ts';
import { applySelectionToElement } from './selection.ts';

/**
 * Method 1: `document.execCommand('insertText')`. It is deprecated but remains
 * the only widely supported way to edit a rich text editor programmatically
 * while preserving the browser's native undo stack and autosave triggers.
 */
export function createExecCommandMethod(priority = 1): InsertionMethod {
  return {
    type: 'EXEC_COMMAND',
    priority,
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- method is chosen by the platform chain
    applicable: (context) => typeof context.document.execCommand === 'function',
    execute: (context) => {
      if (!context.element.isConnected) {
        return Promise.resolve({ success: false, error: 'EDITOR_DETACHED' });
      }
      if (!applySelectionToElement(context)) {
        return Promise.resolve({ success: false, error: 'SELECTION_INVALID' });
      }

      const before = readFieldText(context.element);
      let applied: boolean;
      try {
        /* eslint-disable @typescript-eslint/no-deprecated -- needed for native undo */
        applied = context.document.execCommand('insertText', false, context.text);
        /* eslint-enable @typescript-eslint/no-deprecated */
      } catch {
        applied = false;
      }

      const after = readFieldText(context.element);
      if (!applied || after === before) {
        return Promise.resolve({ success: false, error: 'INSERTION_METHOD_FAILED' });
      }
      return Promise.resolve({ success: true });
    },
  };
}
