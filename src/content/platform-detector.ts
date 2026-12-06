import type { WebmailPlatform } from '../shared/insertion/types.ts';

/**
 * Platform configuration is intentionally data-only: hostname patterns identify
 * the webmail service, DOM markers locate its compose editor, and the method
 * priority list drives the fallback chain. Adapters add behaviour on top.
 */

export const GMAIL_PLATFORM: WebmailPlatform = {
  name: 'gmail',
  hostnamePatterns: ['mail.google.com'],
  domMarkers: [
    'div[contenteditable="true"][g_editable="true"]',
    'div[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"][aria-label*="Message" i]',
  ],
  iframeSelectors: [],
  insertionMethodPriority: ['EXEC_COMMAND', 'DOM_MANIPULATION', 'CLIPBOARD'],
  frameCommunicationStrategy: 'direct',
};

export const OUTLOOK_PLATFORM: WebmailPlatform = {
  name: 'outlook',
  hostnamePatterns: [
    'outlook.live.com',
    'outlook.office.com',
    'outlook.office365.com',
  ],
  domMarkers: [
    '[data-outlook-editor] [contenteditable="true"]',
    '[data-outlook-editor]',
    '.ms-rtestate-write[contenteditable="true"]',
    '#EditorContainer [contenteditable="true"]',
    'div[contenteditable="true"][role="textbox"]',
  ],
  iframeSelectors: ['iframe[id*="Editor"]', 'iframe[title*="Message" i]'],
  insertionMethodPriority: ['EXEC_COMMAND', 'DOM_MANIPULATION', 'CLIPBOARD'],
  frameCommunicationStrategy: 'postMessage',
};

export const YAHOO_PLATFORM: WebmailPlatform = {
  name: 'yahoo',
  hostnamePatterns: ['mail.yahoo.com'],
  domMarkers: [
    '[role="textbox"][data-test-id="compose-editor"]',
    'div[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"]',
  ],
  iframeSelectors: [],
  insertionMethodPriority: ['EXEC_COMMAND', 'DOM_MANIPULATION', 'CLIPBOARD'],
  frameCommunicationStrategy: 'direct',
};

export const PROTON_PLATFORM: WebmailPlatform = {
  name: 'proton',
  hostnamePatterns: ['mail.proton.me', 'beta.proton.me'],
  domMarkers: [
    '.composer-editor[contenteditable="true"]',
    '.ProtonEditor[contenteditable="true"]',
    'div[contenteditable="true"]',
  ],
  iframeSelectors: [],
  insertionMethodPriority: ['DOM_MANIPULATION', 'CLIPBOARD'],
  frameCommunicationStrategy: 'direct',
};

export const ZOHO_PLATFORM: WebmailPlatform = {
  name: 'zoho',
  hostnamePatterns: ['mail.zoho.com'],
  domMarkers: [
    '#editor[contenteditable="true"]',
    '.zoho-editor[contenteditable="true"]',
    'div[contenteditable="true"]',
  ],
  iframeSelectors: [],
  insertionMethodPriority: ['DOM_MANIPULATION', 'CLIPBOARD'],
  frameCommunicationStrategy: 'direct',
};

export const GENERIC_PLATFORM: WebmailPlatform = {
  name: 'unknown',
  hostnamePatterns: [],
  domMarkers: [],
  iframeSelectors: [],
  insertionMethodPriority: [
    'EXEC_COMMAND',
    'INSERT_TEXT_API',
    'DOM_MANIPULATION',
    'CLIPBOARD',
  ],
  frameCommunicationStrategy: 'direct',
};

export const WEBMAIL_PLATFORMS: readonly WebmailPlatform[] = [
  GMAIL_PLATFORM,
  OUTLOOK_PLATFORM,
  YAHOO_PLATFORM,
  PROTON_PLATFORM,
  ZOHO_PLATFORM,
];

export function normalizeHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, '');
}

export function matchesHostname(hostname: string, patterns: readonly string[]): boolean {
  const normalized = normalizeHostname(hostname);
  if (normalized.length === 0) {
    return false;
  }
  return patterns.some((pattern) => {
    const candidate = normalizeHostname(pattern);
    return normalized === candidate || normalized.endsWith(`.${candidate}`);
  });
}

/**
 * Returns the detected webmail platform, or null when the host is not one of
 * the supported webmail services (callers then use the generic adapter).
 */
export function detectPlatform(hostname: string): WebmailPlatform | null {
  return WEBMAIL_PLATFORMS.find((platform) => matchesHostname(hostname, platform.hostnamePatterns)) ?? null;
}

export function detectPlatformForDocument(document: Document): WebmailPlatform | null {
  const view = document.defaultView;
  if (!view) {
    return null;
  }
  return detectPlatform(view.location.hostname);
}
