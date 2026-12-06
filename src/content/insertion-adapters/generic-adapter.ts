import { GENERIC_PLATFORM } from '../platform-detector.ts';
import { BaseInsertionAdapter } from './base-adapter.ts';

/** Fallback for non-webmail contenteditable/textarea fields. */
export class GenericAdapter extends BaseInsertionAdapter {
  readonly platform = GENERIC_PLATFORM;
}
