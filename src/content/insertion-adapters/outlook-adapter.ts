import { OUTLOOK_PLATFORM } from '../platform-detector.ts';
import { BaseInsertionAdapter } from './base-adapter.ts';

/**
 * Outlook Web compose editor. The editor can live in a same-origin or
 * cross-origin iframe; each frame runs its own content script, so this adapter
 * only handles the local editor and the controller routes across frames.
 */
export class OutlookAdapter extends BaseInsertionAdapter {
  readonly platform = OUTLOOK_PLATFORM;
}
