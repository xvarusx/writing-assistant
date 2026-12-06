import { readFieldText } from './field-text.ts';
export { isDomainExcluded } from '../shared/domains.ts';

export type EditableFieldElement = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

export interface FieldDetectorOptions {
  excludedSelectors?: readonly string[];
}

const ALLOWED_INPUT_TYPES = new Set(['text', 'search']);

const SENSITIVE_AUTOCOMPLETE_TOKENS = new Set([
  'current-password',
  'new-password',
  'one-time-code',
  'cc-number',
  'cc-csc',
  'cc-exp',
  'cc-exp-month',
  'cc-exp-year',
  'cc-name',
]);

/**
 * Sensitive identifier detection. Identifiers are tokenized so that
 * `userPassword`, `user_password` and `user-password` are all caught, without
 * matching unrelated words such as `spinner_description` or `secretary`.
 */
const SENSITIVE_TOKENS = new Set([
  'password',
  'passwd',
  'pwd',
  'passcode',
  'secret',
  'otp',
  'pin',
  'cvv',
  'cvc',
  'ssn',
  'securitycode',
  'verificationcode',
  'authcode',
]);

const SENSITIVE_COMPOUNDS = [
  'userpassword',
  'clientsecret',
  'creditcard',
  'cardnumber',
  'ccnumber',
  'apikey',
  'secretkey',
  'privatekey',
  'accesskey',
  'authtoken',
  'accesstoken',
  'sessiontoken',
  'securitycode',
  'verificationcode',
];

function tokenizeIdentifier(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

function isSensitiveIdentifier(value: string): boolean {
  const tokens = tokenizeIdentifier(value);
  if (tokens.some((token) => SENSITIVE_TOKENS.has(token))) {
    return true;
  }
  if (tokens[0] === 'cc' && tokens.length > 1) {
    return true;
  }
  const joined = tokens.join('');
  return SENSITIVE_COMPOUNDS.some((compound) => joined.includes(compound));
}

const CODE_EDITOR_SELECTOR =
  '.cm-editor, .CodeMirror, .monaco-editor, .ace_editor, .prism-editor, pre, code';

const ONLINE_EDITOR_SELECTOR =
  '.kix-appview-editor, .ms-rtestate-write, .notion-page-content, .wiki-content, ' +
  '[data-docs-editor], [data-office-editor], [data-notion-editor], [data-confluence-editor]';

const URL_ONLY_TEXT_RE = /^(https?:\/\/\S+|www\.\S+\.\S+)$/i;

function isEditableContentAttribute(value: string | null): boolean {
  if (value === null) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized === '' || normalized === 'true' || normalized === 'plaintext-only';
}

function isExplicitFalseContentEditable(element: Element): boolean {
  const attr = element.getAttribute('contenteditable');
  return attr !== null && attr.trim().toLowerCase() === 'false';
}

function hasContentEditableAncestor(element: Element): boolean {
  let current = element.parentElement;
  while (current !== null) {
    if (isExplicitFalseContentEditable(current)) {
      return false;
    }
    if (
      current.isContentEditable ||
      isEditableContentAttribute(current.getAttribute('contenteditable'))
    ) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

export function isContentEditableHost(element: Element): element is HTMLElement {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (isExplicitFalseContentEditable(element)) {
    return false;
  }
  const isEditable =
    element.isContentEditable ||
    isEditableContentAttribute(element.getAttribute('contenteditable'));
  if (!isEditable) {
    return false;
  }
  return !hasContentEditableAncestor(element);
}

export function isSupportedElement(element: Element): element is EditableFieldElement {
  if (element instanceof HTMLTextAreaElement) {
    return true;
  }
  if (element instanceof HTMLInputElement) {
    return ALLOWED_INPUT_TYPES.has(element.type.toLowerCase());
  }
  return isContentEditableHost(element);
}

function isHiddenElement(element: HTMLElement): boolean {
  if (element.hasAttribute('hidden')) {
    return true;
  }
  if (element.style.display === 'none' || element.style.visibility === 'hidden') {
    return true;
  }
  if (typeof getComputedStyle === 'function') {
    const computed = getComputedStyle(element);
    if (computed.display === 'none' || computed.visibility === 'hidden') {
      return true;
    }
  }
  return false;
}

function isDisabledOrReadOnly(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    if (element.disabled || element.readOnly) {
      return true;
    }
  }
  if (element.getAttribute('aria-disabled')?.toLowerCase() === 'true') {
    return true;
  }
  if (element.getAttribute('aria-readonly')?.toLowerCase() === 'true') {
    return true;
  }
  return isHiddenElement(element);
}

function isSensitiveField(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement && element.type.toLowerCase() === 'password') {
    return true;
  }

  const autocomplete = element.getAttribute('autocomplete');
  if (autocomplete) {
    const tokens = autocomplete.toLowerCase().split(/\s+/);
    if (tokens.some((token) => SENSITIVE_AUTOCOMPLETE_TOKENS.has(token))) {
      return true;
    }
  }

  if (
    element.hasAttribute('data-sensitive') ||
    element.hasAttribute('data-1p-ignore') ||
    element.getAttribute('data-lpignore')?.toLowerCase() === 'true' ||
    element.hasAttribute('data-bwignore') ||
    element.getAttribute('data-form-type')?.toLowerCase() === 'password'
  ) {
    return true;
  }

  const identifiers = [
    element.getAttribute('name'),
    element.getAttribute('id'),
    element.getAttribute('data-testid'),
    element.getAttribute('aria-label'),
    element.getAttribute('placeholder'),
  ];
  return identifiers.some((value) => value !== null && isSensitiveIdentifier(value));
}

function isUrlField(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement && element.type.toLowerCase() === 'url') {
    return true;
  }
  if (element.getAttribute('inputmode')?.toLowerCase() === 'url') {
    return true;
  }
  const autocomplete = element.getAttribute('autocomplete');
  if (autocomplete?.toLowerCase().split(/\s+/).includes('url')) {
    return true;
  }
  return false;
}

function isCodeEditor(element: HTMLElement): boolean {
  if (element.tagName === 'PRE' || element.tagName === 'CODE') {
    return true;
  }
  if (
    element.getAttribute('role')?.toLowerCase() === 'code' ||
    element.hasAttribute('data-code-editor')
  ) {
    return true;
  }
  return element.closest(CODE_EDITOR_SELECTOR) !== null;
}

function isOnlineEditor(element: HTMLElement): boolean {
  if (element.closest(ONLINE_EDITOR_SELECTOR) !== null) {
    return true;
  }
  // Check for specific attributes used by online editors
  if (
    element.hasAttribute('data-docs-editor') ||
    element.hasAttribute('data-office-editor') ||
    element.hasAttribute('data-notion-editor') ||
    element.hasAttribute('data-confluence-editor')
  ) {
    return true;
  }
  return false;
}

function isExplicitlyExcluded(
  element: HTMLElement,
  excludedSelectors: readonly string[] = [],
): boolean {
  if (
    element.closest(
      '[data-writing-assistant-ignore="true"], [data-wa-ignore="true"], [data-wa-ignore=""]',
    ) !== null
  ) {
    return true;
  }

  for (const rawSelector of excludedSelectors) {
    const selector = rawSelector.trim();
    if (selector.length === 0) {
      continue;
    }
    try {
      if (element.matches(selector) || element.closest(selector) !== null) {
        return true;
      }
    } catch {
      // Ignore malformed user-configured CSS selectors rather than breaking observation.
    }
  }

  return false;
}

export function isExcludedField(element: Element, options?: FieldDetectorOptions): boolean {
  if (!(element instanceof HTMLElement)) {
    return true;
  }
  if (!isSupportedElement(element)) {
    return true;
  }
  if (isDisabledOrReadOnly(element)) {
    return true;
  }
  if (isSensitiveField(element)) {
    return true;
  }
  if (isUrlField(element)) {
    return true;
  }
  if (isCodeEditor(element)) {
    return true;
  }
  if (isOnlineEditor(element)) {
    return true;
  }
  if (isExplicitlyExcluded(element, options?.excludedSelectors)) {
    return true;
  }
  return false;
}

export function isEligibleField(
  element: Element,
  options?: FieldDetectorOptions,
): element is EditableFieldElement {
  return isSupportedElement(element) && !isExcludedField(element, options);
}

/**
 * Insertion targets are deliberately more permissive than suggestion targets.
 * Webmail editors such as Outlook's `.ms-rtestate-write` are excluded from
 * suggestions but must still receive AI insertion, and code/online editors are
 * valid generic contenteditable targets.
 */
export function isInsertionEligibleField(
  element: Element,
  options?: FieldDetectorOptions,
): element is EditableFieldElement {
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  if (!isSupportedElement(element)) {
    return false;
  }
  if (isDisabledOrReadOnly(element)) {
    return false;
  }
  if (isSensitiveField(element)) {
    return false;
  }
  if (isExplicitlyExcluded(element, options?.excludedSelectors)) {
    return false;
  }
  return true;
}

export function resolveInsertionFieldFromTarget(
  target: EventTarget | null,
  options?: FieldDetectorOptions,
): EditableFieldElement | null {
  if (!(target instanceof Element)) {
    return null;
  }
  if (isInsertionEligibleField(target, options)) {
    return target;
  }
  let current: Element | null = target.parentElement;
  while (current !== null) {
    if (isContentEditableHost(current)) {
      return isInsertionEligibleField(current, options) ? current : null;
    }
    current = current.parentElement;
  }
  return null;
}

export function extractFieldText(element: EditableFieldElement): string {
  return readFieldText(element);
}

export function isTextEligible(text: string, minTextLength: number): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length < minTextLength) {
    return false;
  }
  if (URL_ONLY_TEXT_RE.test(trimmed)) {
    return false;
  }
  return true;
}

export function findEditableFields(
  root: ParentNode,
  options?: FieldDetectorOptions,
): EditableFieldElement[] {
  const candidates: Element[] = [];
  if (root instanceof Element && isSupportedElement(root)) {
    candidates.push(root);
  }
  const queried = root.querySelectorAll('input, textarea, [contenteditable]');
  for (const el of queried) {
    candidates.push(el);
  }

  const seen = new Set<EditableFieldElement>();
  const results: EditableFieldElement[] = [];
  for (const candidate of candidates) {
    if (isEligibleField(candidate, options) && !seen.has(candidate)) {
      seen.add(candidate);
      results.push(candidate);
    }
  }
  return results;
}

export function resolveEditableFieldFromTarget(
  target: EventTarget | null,
  options?: FieldDetectorOptions,
): EditableFieldElement | null {
  if (!(target instanceof Element)) {
    return null;
  }
  if (isEligibleField(target, options)) {
    return target;
  }
  let current: Element | null = target.parentElement;
  while (current !== null) {
    if (isContentEditableHost(current)) {
      return isEligibleField(current, options) ? current : null;
    }
    current = current.parentElement;
  }
  return null;
}
