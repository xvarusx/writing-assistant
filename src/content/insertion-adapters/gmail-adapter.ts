import { GMAIL_PLATFORM } from '../platform-detector.ts';
import { BaseInsertionAdapter } from './base-adapter.ts';

/** Gmail compose editor: a contenteditable div flagged with `g_editable`. */
export class GmailAdapter extends BaseInsertionAdapter {
  readonly platform = GMAIL_PLATFORM;
}
