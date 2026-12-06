// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  isEligibleField,
  isExcludedField,
  findEditableFields,
} from '../../src/content/field-detector.ts';
import { isDomainExcluded } from '../../src/content/field-detector.ts';

describe('Field eligibility for suggestion icon', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('Allowed input types', () => {
    it('allows text input', () => {
      const input = document.createElement('input');
      input.type = 'text';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(true);
    });

    it('allows search input', () => {
      const input = document.createElement('input');
      input.type = 'search';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(true);
    });

    it('allows textarea', () => {
      const textarea = document.createElement('textarea');
      document.body.appendChild(textarea);
      expect(isEligibleField(textarea)).toBe(true);
    });

    it('allows contenteditable div', () => {
      const div = document.createElement('div');
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(true);
    });

    it('allows contenteditable plaintext-only', () => {
      const div = document.createElement('div');
      div.setAttribute('contenteditable', 'plaintext-only');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(true);
    });

    it('allows input without type (defaults to text)', () => {
      const input = document.createElement('input');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(true);
    });
  });

  describe('Blocked input types', () => {
    it('blocks password input', () => {
      const input = document.createElement('input');
      input.type = 'password';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks email input', () => {
      const input = document.createElement('input');
      input.type = 'email';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks tel input', () => {
      const input = document.createElement('input');
      input.type = 'tel';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks number input', () => {
      const input = document.createElement('input');
      input.type = 'number';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks url input', () => {
      const input = document.createElement('input');
      input.type = 'url';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks payment-related input types', () => {
      // Note: 'payment' is not a standard HTML input type, but we check for it
      // via autocomplete and other attributes in isSensitiveField
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'cc-number');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks one-time-code input', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'one-time-code');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks hidden input', () => {
      const input = document.createElement('input');
      input.type = 'hidden';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });
  });

  describe('Sensitive autocomplete attributes', () => {
    it('blocks current-password autocomplete', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'current-password');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks new-password autocomplete', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'new-password');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks cc-number autocomplete', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'cc-number');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks cc-csc autocomplete', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'cc-csc');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks cc-exp autocomplete', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('autocomplete', 'cc-exp');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });
  });

  describe('Sensitive field identifiers', () => {
    it('blocks fields with password in name', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'user_password';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks fields with password in id', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.id = 'password_field';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks fields with secret in name', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'client_secret';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks fields with cvv in name', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'cvv_code';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks fields with otp in name', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'otp_code';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('allows normal field names', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'username';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(true);
    });

    it('allows fields with spinner in name (not sensitive)', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.name = 'spinner_description';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(true);
    });
  });

  describe('Online editors (blocked)', () => {
    it('blocks Google Docs editor', () => {
      const div = document.createElement('div');
      div.className = 'kix-appview-editor';
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });

    it('blocks Microsoft 365 editor', () => {
      const div = document.createElement('div');
      div.className = 'ms-rtestate-write';
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });

    it('blocks Notion editor', () => {
      const div = document.createElement('div');
      div.className = 'notion-page-content';
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });

    it('blocks Confluence editor', () => {
      const div = document.createElement('div');
      div.className = 'wiki-content';
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });

    it('blocks CodeMirror editor', () => {
      const div = document.createElement('div');
      div.className = 'CodeMirror';
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });

    it('blocks Monaco editor', () => {
      const div = document.createElement('div');
      div.className = 'monaco-editor';
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });

    it('blocks ACE editor', () => {
      const div = document.createElement('div');
      div.className = 'ace_editor';
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });

    it('blocks generic pre/code elements', () => {
      const pre = document.createElement('pre');
      pre.setAttribute('contenteditable', 'true');
      document.body.appendChild(pre);
      expect(isEligibleField(pre)).toBe(false);

      const code = document.createElement('code');
      code.setAttribute('contenteditable', 'true');
      document.body.appendChild(code);
      expect(isEligibleField(code)).toBe(false);
    });

    it('blocks elements with role=code', () => {
      const div = document.createElement('div');
      div.setAttribute('role', 'code');
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });

    it('blocks elements with data-code-editor', () => {
      const div = document.createElement('div');
      div.setAttribute('data-code-editor', 'true');
      div.setAttribute('contenteditable', 'true');
      document.body.appendChild(div);
      expect(isEligibleField(div)).toBe(false);
    });
  });

  describe('Excluded domains/selectors', () => {
    it('respects excluded domains via isDomainExcluded', () => {
      expect(isDomainExcluded('banking.com', ['banking.com'])).toBe(true);
      expect(isDomainExcluded('api.banking.com', ['banking.com'])).toBe(true);
      expect(isDomainExcluded('other.com', ['banking.com'])).toBe(false);
    });

    it('respects excluded selectors', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'no-ai-assist';
      document.body.appendChild(input);

      expect(isExcludedField(input, { excludedSelectors: ['.no-ai-assist'] })).toBe(true);
    });

    it('respects data-wa-ignore attribute', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('data-wa-ignore', 'true');
      document.body.appendChild(input);

      expect(isExcludedField(input)).toBe(true);
    });

    it('respects data-writing-assistant-ignore attribute', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('data-writing-assistant-ignore', 'true');
      document.body.appendChild(input);

      expect(isExcludedField(input)).toBe(true);
    });
  });

  describe('Disabled/readonly/hidden fields', () => {
    it('blocks disabled input', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.disabled = true;
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks readonly input', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.readOnly = true;
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks readonly textarea', () => {
      const textarea = document.createElement('textarea');
      textarea.readOnly = true;
      document.body.appendChild(textarea);
      expect(isEligibleField(textarea)).toBe(false);
    });

    it('blocks aria-disabled', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('aria-disabled', 'true');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks aria-readonly', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.setAttribute('aria-readonly', 'true');
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks hidden element', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.hidden = true;
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks display:none element', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.style.display = 'none';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });

    it('blocks visibility:hidden element', () => {
      const input = document.createElement('input');
      input.type = 'text';
      input.style.visibility = 'hidden';
      document.body.appendChild(input);
      expect(isEligibleField(input)).toBe(false);
    });
  });

  describe('findEditableFields', () => {
    it('finds all eligible fields in document', () => {
      document.body.innerHTML = `
        <input type="text" id="text1" />
        <input type="search" id="search1" />
        <textarea id="area1"></textarea>
        <div id="ce1" contenteditable="true"></div>
        <input type="password" id="pwd1" />
        <input type="email" id="email1" />
      `;

      const fields = findEditableFields(document);
      const ids = fields.map((f) => f.id).sort();
      expect(ids).toEqual(['area1', 'ce1', 'search1', 'text1']);
    });

    it('excludes nested editable children of contenteditable host', () => {
      document.body.innerHTML = `
        <div id="host" contenteditable="true">
          <p id="child">Child paragraph</p>
        </div>
      `;

      const fields = findEditableFields(document);
      const ids = fields.map((f) => f.id);
      expect(ids).toEqual(['host']);
    });
  });
});
