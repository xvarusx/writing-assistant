import { PROTON_PLATFORM } from '../platform-detector.ts';
import { BaseInsertionAdapter } from './base-adapter.ts';

/**
 * Proton Mail keeps its own editor model, so the chain starts with DOM
 * manipulation instead of `execCommand`.
 */
export class ProtonAdapter extends BaseInsertionAdapter {
  readonly platform = PROTON_PLATFORM;
}
