import { YAHOO_PLATFORM } from '../platform-detector.ts';
import { BaseInsertionAdapter } from './base-adapter.ts';

export class YahooAdapter extends BaseInsertionAdapter {
  readonly platform = YAHOO_PLATFORM;
}
