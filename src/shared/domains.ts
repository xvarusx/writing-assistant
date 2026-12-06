/**
 * Canonical excluded-domain handling.
 *
 * Pure string/URL helpers only: no DOM or `chrome.*` access, so the same
 * normalization runs in the options page, storage merge, background and
 * content scripts.
 */

const MAX_HOSTNAME_LENGTH = 253;

/** Remove a leading `*.` wildcard or a single leading dot. */
function stripLeadingWildcard(value: string): string {
  return value.replace(/^\*\./, '').replace(/^\./, '');
}

function isIpLiteral(hostname: string): boolean {
  const bare = hostname.replace(/^\[/, '').replace(/\]$/, '');
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(bare) || bare.includes(':');
}

/**
 * Normalize a user-provided domain entry to a canonical hostname.
 *
 * Accepts bare hosts, full URLs, wildcard-prefixed hosts, mixed case, ports,
 * paths and trailing dots. Returns `null` for empty or malformed input.
 */
export function normalizeDomainEntry(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  let value = raw.trim().toLowerCase();
  if (value.length === 0) {
    return null;
  }

  value = stripLeadingWildcard(value);
  if (value.length === 0) {
    return null;
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);

  // A bare IPv6 literal such as `::1` must be bracketed before URL parsing.
  // Credentials (`user:pass@host`) and paths are left for the URL parser.
  const looksLikeBareIpv6 =
    !hasScheme &&
    value.includes(':') &&
    !value.startsWith('[') &&
    !/[/@?#]/.test(value) &&
    /^[0-9a-f:.]+$/i.test(value);
  if (looksLikeBareIpv6) {
    value = `[${value}]`;
  }

  let hostname: string;
  try {
    const parsed = new URL(hasScheme ? value : `https://${value}`);
    hostname = parsed.hostname;
  } catch {
    return null;
  }

  hostname = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (hostname.length === 0 || hostname.length > MAX_HOSTNAME_LENGTH) {
    return null;
  }
  if (/[\s/?#@]/.test(hostname)) {
    return null;
  }

  return hostname;
}

/**
 * Normalize a stored list, dropping invalid entries and duplicates while
 * preserving first-seen order.
 */
export function normalizeExcludedDomains(entries: readonly unknown[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const normalized = normalizeDomainEntry(entry);
    if (normalized !== null && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

/**
 * Sanitize a stored `excludedDomains` value. A non-array value falls back to
 * the provided default; array elements that are invalid are dropped.
 */
export function sanitizeExcludedDomains(
  value: unknown,
  fallback: readonly string[] = [],
): string[] {
  if (!Array.isArray(value)) {
    return [...fallback];
  }
  return normalizeExcludedDomains(value);
}

function normalizeCandidateHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.$/, '');
}

function normalizeMatcherEntry(entry: string): string {
  return stripLeadingWildcard(entry.trim().toLowerCase()).replace(/\.$/, '');
}

/**
 * Check whether a hostname matches any excluded entry.
 *
 * A regular domain entry matches itself and its subdomains using a dot
 * boundary. IP literals and `localhost` match exactly only, so dotted numeric
 * strings cannot accidentally match unrelated hosts.
 */
export function isDomainExcluded(
  hostname: string,
  excludedDomains: readonly string[],
): boolean {
  const host = normalizeCandidateHostname(hostname);
  if (host.length === 0) {
    return false;
  }

  for (const rawEntry of excludedDomains) {
    const entry = normalizeMatcherEntry(rawEntry);
    if (entry.length === 0) {
      continue;
    }
    if (host === entry) {
      return true;
    }
    if (isIpLiteral(entry) || entry === 'localhost') {
      continue;
    }
    if (host.endsWith(`.${entry}`)) {
      return true;
    }
  }

  return false;
}

/** Extract the hostname from a page URL, or `null` for non-web schemes. */
export function hostnameFromUrl(url: string | undefined): string | null {
  if (typeof url !== 'string' || url.length === 0) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}
