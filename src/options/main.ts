import type {
  CheckConnectionResponse,
  GetSettingsResponse,
  UpdateSettingsResponse,
} from '../shared/messages.ts';
import { DEFAULT_SETTINGS } from '../shared/default.ts';
import { getChromeApi } from '../shared/storage.ts';
import type { ExtensionSettings, SupportedLanguage } from '../shared/types.ts';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style?: Partial<CSSStyleDeclaration>,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (style) {
    Object.assign(node.style, style);
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

const LABEL: Partial<CSSStyleDeclaration> = {
  display: 'block',
  fontSize: '13px',
  fontWeight: '600',
  color: '#334155',
  marginBottom: '4px',
};
const FIELD: Partial<CSSStyleDeclaration> = {
  width: '100%',
  maxWidth: '420px',
  padding: '6px',
  fontSize: '13px',
  boxSizing: 'border-box',
  marginBottom: '12px',
};
const SECTION: Partial<CSSStyleDeclaration> = {
  marginBottom: '24px',
  paddingBottom: '16px',
  borderBottom: '1px solid #e2e8f0',
};

function section(title: string): HTMLElement {
  const wrapper = el('section', SECTION);
  wrapper.appendChild(el('h2', { fontSize: '15px', margin: '0 0 10px' }, title));
  return wrapper;
}

function numberField(
  label: string,
  value: number,
  min: number,
  max: number,
  step = 1,
): {
  row: HTMLElement;
  input: HTMLInputElement;
} {
  const row = el('div');
  row.append(el('label', LABEL, label));
  const input = el('input', FIELD);
  input.type = 'number';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  row.appendChild(input);
  return { row, input };
}

async function initOptions(): Promise<void> {
  const app = document.querySelector<HTMLElement>('#app');
  if (!app) {
    return;
  }
  const chromeApi = getChromeApi();
  Object.assign(app.style, {
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    maxWidth: '640px',
    margin: '0 auto',
    color: '#0f172a',
  });
  app.appendChild(
    el('h1', { fontSize: '20px', margin: '0 0 16px' }, 'Local Writing Assistant — Settings'),
  );

  const status = el('p', { fontSize: '13px', color: '#64748b', minHeight: '18px' });
  const saveBtn = el(
    'button',
    {
      padding: '8px 16px',
      fontSize: '13px',
      cursor: 'pointer',
      background: '#0284c7',
      color: '#ffffff',
      border: 'none',
      borderRadius: '4px',
    },
    'Save settings',
  );

  // General ----------------------------------------------------------------
  const general = section('General');
  const enabledLabel = el('label', {
    display: 'flex',
    gap: '8px',
    fontSize: '13px',
    marginBottom: '10px',
  });
  const enabled = el('input');
  enabled.type = 'checkbox';
  enabledLabel.append(enabled, document.createTextNode('Enable the writing assistant'));

  const modeLabel = el('label', LABEL, 'Correction mode');
  const mode = el('select', FIELD);
  for (const [value, label] of [
    ['suggestion', 'Suggestion (require acceptance)'],
    ['automatic', 'Automatic (apply immediately)'],
  ] as const) {
    const option = el('option', undefined, label);
    option.value = value;
    mode.appendChild(option);
  }

  const languageLabel = el('label', LABEL, 'Writing language');
  const language = el('select', FIELD);
  for (const [value, label] of [
    ['auto', 'Auto-detect'],
    ['en', 'English'],
    ['fr', 'French'],
  ] as const) {
    const option = el('option', undefined, label);
    option.value = value;
    language.appendChild(option);
  }
  general.append(enabledLabel, modeLabel, mode, languageLabel, language);

  // Model & endpoint --------------------------------------------------------
  const modelSection = section('Model & endpoint');
  const endpointLabel = el('label', LABEL, 'Ollama endpoint');
  const endpoint = el('input', FIELD);
  endpoint.type = 'text';

  const modelLabel = el('label', LABEL, 'Correction model');
  const modelSelect = el('select', FIELD);
  const modelInput = el('input', FIELD);
  modelInput.type = 'text';
  modelInput.placeholder = 'Or type a model name';

  const translationLabel = el('label', LABEL, 'Translation model');
  const translationModel = el('input', FIELD);
  translationModel.type = 'text';
  modelSection.append(
    endpointLabel,
    endpoint,
    modelLabel,
    modelSelect,
    modelInput,
    translationLabel,
    translationModel,
  );

  // Performance -------------------------------------------------------------
  const perf = section('Performance');
  const debounce = numberField('Debounce delay (ms)', DEFAULT_SETTINGS.debounceMs, 0, 10000, 100);
  const debounceRange = el('input', {
    width: '100%',
    maxWidth: '420px',
    marginBottom: '12px',
  });
  debounceRange.type = 'range';
  debounceRange.min = '0';
  debounceRange.max = '10000';
  debounceRange.step = '100';
  const debounceValue = el('span', { fontSize: '12px', color: '#64748b' });
  debounceRange.oninput = () => {
    debounce.input.value = debounceRange.value;
    debounceValue.textContent = `${debounceRange.value} ms`;
  };
  debounce.input.oninput = () => {
    debounceRange.value = debounce.input.value;
    debounceValue.textContent = `${debounce.input.value || '0'} ms`;
  };

  const minLength = numberField('Minimum text length', DEFAULT_SETTINGS.minTextLength, 1, 500);
  const numCtx = numberField('Context window (num_ctx)', DEFAULT_SETTINGS.numCtx, 512, 8192, 256);
  const temperature = numberField('Temperature', DEFAULT_SETTINGS.temperature, 0, 2, 0.05);
  const timeout = numberField(
    'Request timeout (ms)',
    DEFAULT_SETTINGS.requestTimeoutMs,
    1000,
    120000,
    1000,
  );
  perf.append(
    debounce.row,
    debounceRange,
    debounceValue,
    minLength.row,
    numCtx.row,
    temperature.row,
    timeout.row,
  );

  // Privacy / exclusions ----------------------------------------------------
  const privacy = section('Privacy & exclusions');
  const domainLabel = el('label', LABEL, 'Excluded domains (assistant stays inactive there)');
  const domainTable = el('div', { maxWidth: '420px', marginBottom: '8px' });
  const domainList = el('ul', { listStyle: 'none', padding: '0', margin: '0 0 6px' });
  const domainInput = el('input', {
    flex: '1',
    padding: '6px',
    fontSize: '13px',
    boxSizing: 'border-box',
  });
  domainInput.type = 'text';
  domainInput.placeholder = 'example.com';
  const addDomainBtn = el('button', { padding: '6px 10px', cursor: 'pointer' }, 'Add');
  const domainRow = el('div', { display: 'flex', gap: '6px', maxWidth: '420px' });

  let excludedDomains: string[] = [];
  function renderDomains(): void {
    domainList.replaceChildren();
    excludedDomains.forEach((domain, index) => {
      const li = el('li', {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '4px 6px',
        borderBottom: '1px solid #f1f5f9',
        fontSize: '13px',
      });
      li.appendChild(document.createTextNode(domain));
      const remove = el(
        'button',
        { cursor: 'pointer', border: 'none', background: 'none', color: '#dc2626' },
        'Remove',
      );
      remove.onclick = () => {
        excludedDomains = excludedDomains.filter((_, i) => i !== index);
        renderDomains();
      };
      li.appendChild(remove);
      domainList.appendChild(li);
    });
  }
  addDomainBtn.onclick = () => {
    const value = domainInput.value.trim().toLowerCase();
    if (value && !excludedDomains.includes(value)) {
      excludedDomains.push(value);
      renderDomains();
    }
    domainInput.value = '';
  };
  domainRow.append(domainInput, addDomainBtn);
  domainTable.append(domainList, domainRow);

  const selectorLabel = el('label', LABEL, 'Excluded CSS selectors');
  const selectors = el('textarea', {
    width: '100%',
    maxWidth: '420px',
    boxSizing: 'border-box',
    minHeight: '60px',
    padding: '6px',
    fontSize: '13px',
  });
  selectors.placeholder = '.secret-input\n#private-field';
  privacy.append(domainLabel, domainTable, selectorLabel, selectors);

  app.append(general, modelSection, perf, privacy, status, saveBtn);

  function applySettings(settings: ExtensionSettings): void {
    enabled.checked = settings.enabled;
    mode.value = settings.correctionMode;
    language.value = settings.defaultLanguage;
    endpoint.value = settings.ollamaEndpoint;
    modelInput.value = settings.model;
    translationModel.value = settings.translationModel;
    debounce.input.value = String(settings.debounceMs);
    debounceRange.value = String(settings.debounceMs);
    debounceValue.textContent = `${String(settings.debounceMs)} ms`;
    minLength.input.value = String(settings.minTextLength);
    numCtx.input.value = String(settings.numCtx);
    temperature.input.value = String(settings.temperature);
    timeout.input.value = String(settings.requestTimeoutMs);
    excludedDomains = [...settings.excludedDomains];
    renderDomains();
    selectors.value = settings.excludedSelectors.join('\n');
  }

  async function load(): Promise<ExtensionSettings> {
    if (!chromeApi?.runtime.sendMessage) {
      return DEFAULT_SETTINGS;
    }
    try {
      const response = await chromeApi.runtime.sendMessage<
        { type: 'GET_SETTINGS' },
        GetSettingsResponse
      >({
        type: 'GET_SETTINGS',
      });
      return response.ok ? response.data : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  async function loadModels(endpointOverride?: string): Promise<void> {
    if (!chromeApi?.runtime.sendMessage) {
      return;
    }
    try {
      const response = await chromeApi.runtime.sendMessage<
        { type: 'CHECK_CONNECTION'; endpoint?: string },
        CheckConnectionResponse
      >({ type: 'CHECK_CONNECTION', ...(endpointOverride ? { endpoint: endpointOverride } : {}) });
      modelSelect.replaceChildren();
      if (response.ok && response.data.connected) {
        for (const m of response.data.availableModels) {
          const option = el('option', undefined, m.name);
          option.value = m.name;
          modelSelect.appendChild(option);
        }
        modelSelect.disabled = false;
      } else {
        modelSelect.disabled = true;
      }
    } catch {
      modelSelect.disabled = true;
    }
  }

  // Ensure the configured model is selected in the dropdown if it appears in the
  // available models list. If not, leave the dropdown on its default (first
  // option) so the text input below takes precedence.
  function selectConfiguredModel(settings: ExtensionSettings): void {
    for (const option of modelSelect.options) {
      if (option.value === settings.model) {
        modelSelect.value = settings.model;
        return;
      }
    }
    // Model not in list — leave dropdown unselected; text input wins.
  }

  saveBtn.onclick = async () => {
    if (!chromeApi?.runtime.sendMessage) {
      status.textContent = 'Extension runtime unavailable; settings were not saved.';
      return;
    }
    const typedModel = modelInput.value.trim();
    const selectedModel = typedModel.length > 0 ? typedModel : (modelSelect.value || DEFAULT_SETTINGS.model);
    const payload: Partial<ExtensionSettings> = {
      enabled: enabled.checked,
      correctionMode: mode.value === 'automatic' ? 'automatic' : 'suggestion',
      defaultLanguage: language.value as SupportedLanguage,
      ollamaEndpoint: endpoint.value.trim() || DEFAULT_SETTINGS.ollamaEndpoint,
      model: selectedModel,
      translationModel: translationModel.value.trim() || DEFAULT_SETTINGS.translationModel,
      debounceMs: Number(debounce.input.value) || 0,
      minTextLength: Math.max(1, Number(minLength.input.value) || 1),
      numCtx: Math.max(512, Number(numCtx.input.value) || DEFAULT_SETTINGS.numCtx),
      temperature: Number(temperature.input.value) || 0,
      requestTimeoutMs: Math.max(
        1000,
        Number(timeout.input.value) || DEFAULT_SETTINGS.requestTimeoutMs,
      ),
      excludedDomains: [...excludedDomains],
      excludedSelectors: selectors.value
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    };

    try {
      const response = await chromeApi.runtime.sendMessage<
        { type: 'UPDATE_SETTINGS'; settings: Partial<ExtensionSettings> },
        UpdateSettingsResponse
      >({ type: 'UPDATE_SETTINGS', settings: payload });
      status.textContent = response.ok
        ? 'Settings saved.'
        : `Save failed: ${response.error.message}`;
      if (response.ok) {
        applySettings(response.data);
      }
    } catch (err) {
      status.textContent = err instanceof Error ? err.message : 'Save failed.';
    }
  };

  applySettings(await load());
  await loadModels();
  const loadedSettings = await load();
  selectConfiguredModel(loadedSettings);
}

void initOptions();
