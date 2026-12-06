import { describe, expect, it } from 'vitest';
import {
  detectPlatform,
  matchesHostname,
  normalizeHostname,
} from '../../src/content/platform-detector.ts';

describe('platform detection', () => {
  it('matches exact hosts and subdomains', () => {
    expect(matchesHostname('mail.google.com', ['mail.google.com'])).toBe(true);
    expect(matchesHostname('www.mail.google.com', ['mail.google.com'])).toBe(true);
    expect(matchesHostname('mail.google.com.evil.test', ['mail.google.com'])).toBe(false);
    expect(matchesHostname('', ['mail.google.com'])).toBe(false);
  });

  it('normalizes case and the www prefix', () => {
    expect(normalizeHostname('  WWW.Mail.Proton.ME ')).toBe('mail.proton.me');
  });

  it('detects every supported webmail platform', () => {
    expect(detectPlatform('mail.google.com')?.name).toBe('gmail');
    expect(detectPlatform('outlook.live.com')?.name).toBe('outlook');
    expect(detectPlatform('outlook.office.com')?.name).toBe('outlook');
    expect(detectPlatform('outlook.office365.com')?.name).toBe('outlook');
    expect(detectPlatform('mail.yahoo.com')?.name).toBe('yahoo');
    expect(detectPlatform('mail.proton.me')?.name).toBe('proton');
    expect(detectPlatform('beta.proton.me')?.name).toBe('proton');
    expect(detectPlatform('mail.zoho.com')?.name).toBe('zoho');
  });

  it('returns null for unrelated hosts', () => {
    expect(detectPlatform('example.com')).toBeNull();
    expect(detectPlatform('gmail.com')).toBeNull();
  });

  it('keeps the documented method priority per platform', () => {
    expect(detectPlatform('mail.google.com')?.insertionMethodPriority).toEqual([
      'EXEC_COMMAND',
      'DOM_MANIPULATION',
      'CLIPBOARD',
    ]);
    expect(detectPlatform('outlook.live.com')?.insertionMethodPriority).toEqual([
      'EXEC_COMMAND',
      'DOM_MANIPULATION',
      'CLIPBOARD',
    ]);
    expect(detectPlatform('mail.proton.me')?.insertionMethodPriority).toEqual([
      'DOM_MANIPULATION',
      'CLIPBOARD',
    ]);
    expect(detectPlatform('mail.zoho.com')?.insertionMethodPriority).toEqual([
      'DOM_MANIPULATION',
      'CLIPBOARD',
    ]);
  });
});
