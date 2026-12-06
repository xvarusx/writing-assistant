import { describe, expect, it } from 'vitest';
import {
  hostnameFromUrl,
  isDomainExcluded,
  normalizeDomainEntry,
  normalizeExcludedDomains,
  sanitizeExcludedDomains,
} from '../../src/shared/domains.ts';

describe('normalizeDomainEntry', () => {
  it('normalizes hosts, URLs, wildcards, case and trailing dots', () => {
    expect(normalizeDomainEntry('https://Example.COM/path?q=1')).toBe('example.com');
    expect(normalizeDomainEntry('*.example.org')).toBe('example.org');
    expect(normalizeDomainEntry('.example.net')).toBe('example.net');
    expect(normalizeDomainEntry('example.com.')).toBe('example.com');
    expect(normalizeDomainEntry('  EXAMPLE.com:8443  ')).toBe('example.com');
    expect(normalizeDomainEntry('user:pass@example.com/path')).toBe('example.com');
  });

  it('supports IPv4, IPv6 and localhost', () => {
    expect(normalizeDomainEntry('127.0.0.1')).toBe('127.0.0.1');
    expect(normalizeDomainEntry('[::1]')).toBe('[::1]');
    expect(normalizeDomainEntry('::1')).toBe('[::1]');
    expect(normalizeDomainEntry('localhost')).toBe('localhost');
  });

  it('converts internationalized names to their ASCII hostname form', () => {
    const normalized = normalizeDomainEntry('münich.example');
    expect(normalized).not.toBeNull();
    expect(normalized).toMatch(/^xn--/);
  });

  it('rejects empty, invalid and unparseable input', () => {
    expect(normalizeDomainEntry('')).toBeNull();
    expect(normalizeDomainEntry('   ')).toBeNull();
    expect(normalizeDomainEntry(42)).toBeNull();
    expect(normalizeDomainEntry('not a host')).toBeNull();
    expect(normalizeDomainEntry('http://')).toBeNull();
  });
});

describe('normalizeExcludedDomains', () => {
  it('deduplicates variants and preserves first-seen order', () => {
    expect(
      normalizeExcludedDomains([
        'Example.com',
        'https://example.com/path',
        '*.example.org',
        'example.org',
        'bad host',
      ]),
    ).toEqual(['example.com', 'example.org']);
  });

  it('falls back to the default for non-array values and drops invalid entries', () => {
    expect(sanitizeExcludedDomains('example.com', ['fallback.test'])).toEqual([
      'fallback.test',
    ]);
    expect(sanitizeExcludedDomains(['example.com', '', 'bad host'])).toEqual(['example.com']);
  });
});

describe('isDomainExcluded', () => {
  const entries = ['example.com', 'mail.example.org', '127.0.0.1', 'localhost', '[::1]'];

  it('matches the entry and its subdomains with a dot boundary', () => {
    expect(isDomainExcluded('example.com', entries)).toBe(true);
    expect(isDomainExcluded('mail.example.com', entries)).toBe(true);
    expect(isDomainExcluded('a.b.example.com', entries)).toBe(true);
  });

  it('does not match lookalikes or siblings', () => {
    expect(isDomainExcluded('notexample.com', entries)).toBe(false);
    expect(isDomainExcluded('example.com.evil.test', entries)).toBe(false);
    expect(isDomainExcluded('example.org', entries)).toBe(false);
    expect(isDomainExcluded('inbox.example.org', entries)).toBe(false);
  });

  it('matches IPs and localhost exactly only', () => {
    expect(isDomainExcluded('127.0.0.1', entries)).toBe(true);
    expect(isDomainExcluded('127.0.0.10', entries)).toBe(false);
    expect(isDomainExcluded('localhost', entries)).toBe(true);
    expect(isDomainExcluded('sub.localhost', entries)).toBe(false);
    expect(isDomainExcluded('[::1]', entries)).toBe(true);
  });

  it('handles wildcard-prefixed entries and empty input', () => {
    expect(isDomainExcluded('a.example.dev', ['*.example.dev'])).toBe(true);
    expect(isDomainExcluded('', ['example.com'])).toBe(false);
    expect(isDomainExcluded('example.com', [])).toBe(false);
  });
});

describe('hostnameFromUrl', () => {
  it('extracts web hostnames and ignores non-web schemes', () => {
    expect(hostnameFromUrl('https://Mail.Example.com/inbox')).toBe('mail.example.com');
    expect(hostnameFromUrl('chrome-extension://abc/options.html')).toBeNull();
    expect(hostnameFromUrl(undefined)).toBeNull();
    expect(hostnameFromUrl('not a url')).toBeNull();
  });
});
