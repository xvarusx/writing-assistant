import type { InsertionMethod } from '../../shared/insertion/types.ts';

const CLIPBOARD_MESSAGE = 'AI text copied to clipboard. Paste with Ctrl/Cmd+V.';

function copyViaCommand(document: Document, text: string): boolean {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- fallback for insecure contexts
  if (typeof document.execCommand !== 'function') {
    return false;
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.top = '-1000px';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.select();
  try {
    /* eslint-disable @typescript-eslint/no-deprecated -- fallback for insecure contexts */
    return document.execCommand('copy');
    /* eslint-enable @typescript-eslint/no-deprecated */
  } catch {
    return false;
  } finally {
    helper.remove();
  }
}

/**
 * Writes text to the clipboard, falling back to the legacy copy command when
 * the async Clipboard API is unavailable (for example on plain HTTP pages).
 */
export async function copyTextToClipboard(
  window: Window,
  document: Document,
  text: string,
): Promise<boolean> {
  const clipboard = window.navigator.clipboard;
  if (typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // Permission denied or insecure context: try the legacy path.
    }
  }
  return copyViaCommand(document, text);
}

/** Method 4: clipboard fallback with a non-blocking toast notification. */
export function createClipboardFallbackMethod(priority = 100): InsertionMethod {
  return {
    type: 'CLIPBOARD',
    priority,
    applicable: () => true,
    execute: async (context) => {
      const copied = await copyTextToClipboard(context.window, context.document, context.text);
      if (!copied) {
        return { success: false, error: 'CLIPBOARD_WRITE_FAILED' };
      }
      context.notifyClipboard?.(CLIPBOARD_MESSAGE);
      return { success: true };
    },
  };
}

/**
 * Subtle, auto-dismissing toast rendered in a shadow root so page styles cannot
 * leak into it and it never steals focus from the editor.
 */
export function showClipboardToast(document: Document, message: string): void {
  const host = document.createElement('div');
  host.setAttribute('data-wa-clipboard-toast', '');
  host.style.position = 'fixed';
  host.style.bottom = '20px';
  host.style.left = '50%';
  host.style.transform = 'translateX(-50%)';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';

  const shadow = host.attachShadow({ mode: 'open' });
  const box = document.createElement('div');
  box.textContent = message;
  box.style.cssText = [
    'background: rgba(15, 23, 42, 0.94)',
    'color: #f8fafc',
    'font: 13px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    'padding: 10px 14px',
    'border-radius: 8px',
    'box-shadow: 0 6px 24px rgba(0, 0, 0, 0.24)',
    'max-width: 320px',
    'text-align: center',
  ].join(';');
  shadow.appendChild(box);

  document.body.appendChild(host);
  setTimeout(() => {
    host.remove();
  }, 3000);
}
