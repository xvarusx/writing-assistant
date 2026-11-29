// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  extractFieldText,
  findEditableFields,
  isDomainExcluded,
  isEligibleField,
  isTextEligible,
  resolveEditableFieldFromTarget,
} from '../../src/content/field-detector.ts';

describe('field-detector', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('detects text inputs, search inputs, textareas, and root contenteditable hosts', () => {
    document.body.innerHTML = `
      <input id="txt" type="text" />
      <input id="default-txt" />
      <input id="srch" type="search" />
      <textarea id="area"></textarea>
      <div id="ce-true" contenteditable="true"><p id="ce-child">nested paragraph</p></div>
      <div id="ce-plain" contenteditable="plaintext-only"></div>
    `;

    const fields = findEditableFields(document);
    const ids = fields.map((el) => el.id);

    expect(ids).toEqual(['txt', 'default-txt', 'srch', 'area', 'ce-true', 'ce-plain']);
    expect(resolveEditableFieldFromTarget(document.getElementById('ce-child'))?.id).toBe('ce-true');
  });

  it('excludes password, hidden, disabled, readonly, url, and unsupported inputs', () => {
    document.body.innerHTML = `
      <input id="pwd" type="password" />
      <input id="hid" type="hidden" />
      <input id="dis" type="text" disabled />
      <textarea id="ro" readonly></textarea>
      <input id="aria-dis" type="text" aria-disabled="true" />
      <input id="aria-ro" type="text" aria-readonly="true" />
      <input id="url-type" type="url" />
      <input id="url-mode" type="text" inputmode="url" />
      <input id="email-type" type="email" />
      <input id="num-type" type="number" />
      <div id="hidden-div" contenteditable="true" hidden></div>
      <div id="none-div" contenteditable="true" style="display: none"></div>
      <div id="false-ce" contenteditable="false"></div>
    `;

    expect(findEditableFields(document)).toEqual([]);
  });

  it('excludes sensitive fields without false positives on normal field names', () => {
    document.body.innerHTML = `
      <input id="ac-pwd" type="text" autocomplete="current-password" />
      <input id="ac-otp" type="text" autocomplete="one-time-code" />
      <input id="data-sens" type="text" data-sensitive />
      <input id="onepass" type="text" data-1p-ignore />
      <input id="name-pwd" type="text" name="user_password" />
      <input id="name-otp" type="text" name="otp_code" />
      <input id="opinion" type="text" name="user_opinion" />
      <textarea id="spinner-note" name="spinner_description"></textarea>
    `;

    const ids = findEditableFields(document).map((el) => el.id);
    expect(ids).toEqual(['opinion', 'spinner-note']);
  });

  it('excludes code editors and user-excluded selectors', () => {
    document.body.innerHTML = `
      <div class="cm-editor"><div class="cm-content" contenteditable="true"></div></div>
      <div class="monaco-editor"><textarea class="inputarea"></textarea></div>
      <div class="ace_editor"><textarea class="ace_text-input"></textarea></div>
      <pre id="pre-ce" contenteditable="true"></pre>
      <div id="role-code" contenteditable="true" role="code"></div>
      <textarea id="wa-ignored" data-wa-ignore="true"></textarea>
      <textarea id="custom-ignored" class="no-ai-assist"></textarea>
      <textarea id="allowed"></textarea>
    `;

    const fields = findEditableFields(document, {
      excludedSelectors: ['.no-ai-assist', '[invalid-selector'],
    });
    expect(fields.map((el) => el.id)).toEqual(['allowed']);
    const allowed = document.getElementById('allowed');
    expect(allowed).not.toBeNull();
    if (allowed) {
      expect(isEligibleField(allowed)).toBe(true);
    }
  });

  it('extracts text and validates minimum threshold and URL-only strings', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = 'Hello world! This is long enough.';

    const ce = document.createElement('div');
    ce.setAttribute('contenteditable', 'true');
    ce.textContent = 'Bonjour tout le monde, comment allez-vous ?';

    expect(extractFieldText(input)).toBe('Hello world! This is long enough.');
    expect(extractFieldText(ce)).toBe('Bonjour tout le monde, comment allez-vous ?');

    expect(isTextEligible('short query', 20)).toBe(false);
    expect(isTextEligible('   only spaces       ', 20)).toBe(false);
    expect(isTextEligible('https://example.com/some/very/long/path/that/exceeds/twenty', 20)).toBe(
      false,
    );
    expect(isTextEligible('This sentence has more than twenty characters.', 20)).toBe(true);
  });

  it('matches excluded domains safely at domain boundaries', () => {
    const excluded = ['mail.google.com', '*.internal.local'];

    expect(isDomainExcluded('mail.google.com', excluded)).toBe(true);
    expect(isDomainExcluded('app.internal.local', excluded)).toBe(true);
    expect(isDomainExcluded('internal.local', excluded)).toBe(true);
    expect(isDomainExcluded('notgoogle.com', excluded)).toBe(false);
    expect(isDomainExcluded('evil-internal.local', excluded)).toBe(false);
  });
});
