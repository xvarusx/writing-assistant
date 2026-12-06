import { getChromeApi } from '../shared/storage.ts';

/**
 * Sends a runtime message and narrows the response to the expected envelope.
 * `chrome.runtime.sendMessage` types its first generic as the *message*, so the
 * response is narrowed here instead of at every call site.
 */
export async function sendRuntimeMessage<T>(message: unknown): Promise<T> {
  const chromeApi = getChromeApi();
  if (!chromeApi) {
    throw new Error('Extension runtime unavailable.');
  }
  const response: unknown = await chromeApi.runtime.sendMessage(message);
  return response as T;
}

/** Same narrowing for `chrome.tabs.sendMessage`. */
export async function sendTabMessage<T>(
  tabId: number,
  message: unknown,
): Promise<T> {
  const chromeApi = getChromeApi();
  if (!chromeApi) {
    throw new Error('Extension runtime unavailable.');
  }
  const response: unknown = await chromeApi.tabs.sendMessage(tabId, message);
  return response as T;
}
