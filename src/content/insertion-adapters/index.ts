import type { WebmailPlatform } from '../../shared/insertion/types.ts';
import type { InsertionAdapter } from './base-adapter.ts';
import { GmailAdapter } from './gmail-adapter.ts';
import { OutlookAdapter } from './outlook-adapter.ts';
import { YahooAdapter } from './yahoo-adapter.ts';
import { ProtonAdapter } from './proton-adapter.ts';
import { ZohoAdapter } from './zoho-adapter.ts';
import { GenericAdapter } from './generic-adapter.ts';

/**
 * Adapters are stateless, so a fresh instance per insertion keeps the platform
 * choice explicit and avoids sharing mutable notification callbacks.
 */
export function createAdapter(
  platform: WebmailPlatform | null,
  notifyClipboard?: (message: string) => void,
): InsertionAdapter {
  switch (platform?.name) {
    case 'gmail':
      return new GmailAdapter(notifyClipboard);
    case 'outlook':
      return new OutlookAdapter(notifyClipboard);
    case 'yahoo':
      return new YahooAdapter(notifyClipboard);
    case 'proton':
      return new ProtonAdapter(notifyClipboard);
    case 'zoho':
      return new ZohoAdapter(notifyClipboard);
    default:
      return new GenericAdapter(notifyClipboard);
  }
}
