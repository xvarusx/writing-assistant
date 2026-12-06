import { ZOHO_PLATFORM } from '../platform-detector.ts';
import { BaseInsertionAdapter } from './base-adapter.ts';

/**
 * Zoho Mail uses a custom editor model, so the chain starts with DOM
 * manipulation instead of `execCommand`.
 */
export class ZohoAdapter extends BaseInsertionAdapter {
  readonly platform = ZOHO_PLATFORM;
}
