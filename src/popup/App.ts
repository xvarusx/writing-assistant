import type { CheckConnectionResponse, GenerateEmailResponse } from '../shared/messages.ts';
import { getChromeApi } from '../shared/storage.ts';
import type { EmailTone } from '../shared/types.ts';

let emailRequestCounter = 0;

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

const LABEL_STYLE: Partial<CSSStyleDeclaration> = {
  display: 'block',
  fontSize: '12px',
  fontWeight: '600',
  color: '#475569',
  marginBottom: '4px',
};

/** T022: actionable Ollama CORS guidance triggered by ORIGIN_FORBIDDEN. */
function renderCorsGuidance(container: HTMLElement, extensionId?: string): void {
  container.replaceChildren();

  const title = el(
    'h2',
    { fontSize: '14px', margin: '8px 0 4px', color: '#b91c1c' },
    'CORS Configuration Needed',
  );
  const para = el(
    'p',
    { fontSize: '12px', margin: '0 0 8px', color: '#475569' },
    'Ollama rejected the extension origin (HTTP 403). Restart Ollama with one of:',
  );
  container.append(title, para);

  const commands: Array<{ label: string; value: string; note?: string }> = [];

  // Option 1: Exact extension ID (works on all Ollama versions)
  if (extensionId) {
    commands.push({
      label: 'Exact extension ID (recommended, works on all versions)',
      value: `OLLAMA_ORIGINS="chrome-extension://${extensionId}"`,
    });
  }

  // Option 2: Wildcard (requires Ollama 0.3.0+)
  commands.push({
    label: 'Wildcard (requires Ollama ≥ 0.3.0)',
    value: 'OLLAMA_ORIGINS="chrome-extension://*"',
    note: 'May not work on older Ollama versions',
  });

  for (const cmd of commands) {
    const wrapper = el('div', { marginBottom: '10px' });
    const label = el('div', { fontSize: '11px', color: '#64748b', marginBottom: '4px' }, cmd.label);
    const code = el(
      'code',
      {
        display: 'block',
        background: '#f1f5f9',
        padding: '6px',
        borderRadius: '4px',
        fontSize: '11px',
        wordBreak: 'break-all',
      },
      cmd.value,
    );
    wrapper.append(label, code);
    if (cmd.note) {
      const note = el('div', { fontSize: '10px', color: '#94a3b8', marginTop: '2px' }, cmd.note);
      wrapper.append(note);
    }
    const copyBtn = el('button', { marginTop: '4px', cursor: 'pointer', fontSize: '11px' }, 'Copy');
    copyBtn.onclick = () => {
      void navigator.clipboard.writeText(cmd.value).then(() => {
        copyBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyBtn.textContent = 'Copy';
        }, 1500);
      });
    };
    wrapper.append(copyBtn);
    container.append(wrapper);
  }
  // Remove trailing margin from last wrapper
  const lastWrapper = container.lastElementChild;
  if (lastWrapper instanceof HTMLElement) {
    lastWrapper.style.marginBottom = '0';
  }
}

function renderStatusDot(status: 'checking' | 'connected' | 'disconnected'): HTMLElement {
  const dot = el('span', {
    display: 'inline-block',
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    marginRight: '6px',
    background:
      status === 'connected' ? '#16a34a' : status === 'disconnected' ? '#dc2626' : '#f59e0b',
  });
  return dot;
}

function initPopup(): void {
  const app = document.querySelector<HTMLElement>('#app');
  if (!app) {
    return;
  }

  const chromeApi = getChromeApi();
  Object.assign(app.style, {
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    padding: '12px',
    minWidth: '300px',
    color: '#0f172a',
  });

  const heading = el('h1', { fontSize: '15px', margin: '0 0 8px' }, 'Local Writing Assistant');

  const tabBar = el('div', { display: 'flex', gap: '4px', marginBottom: '10px' });
  const statusTab = el('button', { flex: '1', padding: '6px', cursor: 'pointer' }, 'Status');
  const emailTab = el('button', { flex: '1', padding: '6px', cursor: 'pointer' }, 'Write Email');
  tabBar.append(statusTab, emailTab);

  const statusPanel = el('div');
  const emailPanel = el('div', { display: 'none' });
  app.append(heading, tabBar, statusPanel, emailPanel);

  function activate(which: 'status' | 'email'): void {
    const isStatus = which === 'status';
    statusPanel.style.display = isStatus ? 'block' : 'none';
    emailPanel.style.display = isStatus ? 'none' : 'block';
    statusTab.style.background = isStatus ? '#0284c7' : '#f1f5f9';
    statusTab.style.color = isStatus ? '#ffffff' : '#475569';
    emailTab.style.background = isStatus ? '#f1f5f9' : '#0284c7';
    emailTab.style.color = isStatus ? '#475569' : '#ffffff';
    if (isStatus) {
      void refreshStatus();
    }
  }
  statusTab.onclick = () => {
    activate('status');
  };
  emailTab.onclick = () => {
    activate('email');
  };

  // ---------- Status panel (T022 + T033) ----------
  const health = el('div', { fontSize: '13px', marginBottom: '8px' });
  const guidance = el('div');
  const modelLabel = el('label', LABEL_STYLE, 'Local model');
  const modelSelect = el('select', {
    width: '100%',
    padding: '5px',
    fontSize: '12px',
    marginBottom: '8px',
  });
  const refreshBtn = el('button', { padding: '5px 10px', cursor: 'pointer' }, 'Refresh connection');

  async function refreshStatus(): Promise<void> {
    health.replaceChildren(
      renderStatusDot('checking'),
      document.createTextNode('Checking local Ollama...'),
    );
    guidance.replaceChildren();
    if (!chromeApi?.runtime.sendMessage) {
      health.replaceChildren(
        renderStatusDot('disconnected'),
        document.createTextNode('Extension runtime unavailable.'),
      );
      return;
    }

    try {
      const response = await chromeApi.runtime.sendMessage<
        { type: 'CHECK_CONNECTION' },
        CheckConnectionResponse
      >({ type: 'CHECK_CONNECTION' });

      if (!response.ok) {
        if (response.error.code === 'ORIGIN_FORBIDDEN') {
          renderCorsGuidance(guidance, chromeApi.runtime.id);
          health.replaceChildren(
            renderStatusDot('disconnected'),
            document.createTextNode('Blocked by Ollama CORS policy.'),
          );
        } else {
          health.replaceChildren(
            renderStatusDot('disconnected'),
            document.createTextNode(`Error: ${response.error.message}`),
          );
        }
        return;
      }

      const { connected, availableModels, hasConfiguredModel, error } = response.data;
      if (!connected) {
        if (error?.code === 'ORIGIN_FORBIDDEN') {
          renderCorsGuidance(guidance, chromeApi.runtime.id);
        }
        health.replaceChildren(
          renderStatusDot('disconnected'),
          document.createTextNode(error?.message ?? 'Ollama is not reachable.'),
        );
        return;
      }

      health.replaceChildren(
        renderStatusDot('connected'),
        document.createTextNode(
          hasConfiguredModel
            ? `Connected — ${String(availableModels.length)} local model(s) available.`
            : 'Connected — configured model is missing; choose one below.',
        ),
      );

      const previous = modelSelect.value;
      modelSelect.replaceChildren();
      for (const model of availableModels) {
        const option = el('option', undefined, model.name);
        option.value = model.name;
        modelSelect.appendChild(option);
      }
      if (previous && availableModels.some((m) => m.name === previous)) {
        modelSelect.value = previous;
      }
      modelSelect.disabled = availableModels.length === 0;
    } catch (err) {
      health.replaceChildren(
        renderStatusDot('disconnected'),
        document.createTextNode(err instanceof Error ? err.message : 'Connection check failed.'),
      );
    }
  }

  modelSelect.onchange = () => {
    if (!chromeApi?.runtime.sendMessage || !modelSelect.value) {
      return;
    }
    void chromeApi.runtime
      .sendMessage({
        type: 'UPDATE_SETTINGS',
        settings: { model: modelSelect.value },
      })
      .then(() => void refreshStatus());
  };
  refreshBtn.onclick = () => void refreshStatus();
  statusPanel.append(health, guidance, modelLabel, modelSelect, refreshBtn);

  // ---------- Write Email panel (T029) ----------
  const notesLabel = el('label', LABEL_STYLE, 'Your notes (one point per line)');
  const notes = el('textarea', {
    width: '100%',
    minHeight: '70px',
    boxSizing: 'border-box',
    fontSize: '12px',
    padding: '6px',
    resize: 'vertical',
  });
  notes.placeholder = 'Follow up on the Q3 report\nMention the Friday deadline\nThank the team';

  const toneLabel = el('label', LABEL_STYLE, 'Tone');
  const toneSelect = el('select', { width: '100%', padding: '5px', fontSize: '12px' });
  for (const [value, label] of [
    ['professional', 'Professional'],
    ['friendly', 'Friendly'],
    ['concise', 'Concise'],
  ] as const) {
    const option = el('option', undefined, label);
    option.value = value;
    toneSelect.appendChild(option);
  }

  const generateBtn = el(
    'button',
    {
      width: '100%',
      padding: '7px',
      cursor: 'pointer',
      background: '#0284c7',
      color: '#ffffff',
      border: 'none',
      borderRadius: '4px',
      marginTop: '8px',
    },
    'Generate draft',
  );

  const draftResult = el('div', { marginTop: '10px', display: 'none' });
  const subjectLabel = el('label', LABEL_STYLE, 'Subject');
  const subjectOut = el('input', {
    width: '100%',
    boxSizing: 'border-box',
    padding: '5px',
    fontSize: '12px',
  });
  const bodyLabel = el('label', LABEL_STYLE, 'Body');
  const bodyOut = el('textarea', {
    width: '100%',
    minHeight: '110px',
    boxSizing: 'border-box',
    padding: '6px',
    fontSize: '12px',
    resize: 'vertical',
  });
  const actionBar = el('div', { display: 'flex', gap: '6px', marginTop: '6px' });
  const insertBtn = el(
    'button',
    { flex: '1', padding: '6px', cursor: 'pointer' },
    'Insert into webmail',
  );
  const copyBtn = el('button', { flex: '1', padding: '6px', cursor: 'pointer' }, 'Copy');
  actionBar.append(insertBtn, copyBtn);
  draftResult.append(subjectLabel, subjectOut, bodyLabel, bodyOut, actionBar);

  const emailGuidance = el('div');
  const emailStatus = el('p', { fontSize: '12px', color: '#64748b', margin: '6px 0 0' });

  generateBtn.onclick = async () => {
    emailStatus.textContent = 'Generating draft locally...';
    draftResult.style.display = 'none';
    emailGuidance.replaceChildren();
    if (!chromeApi?.runtime.sendMessage) {
      emailStatus.textContent = 'Extension runtime unavailable.';
      return;
    }

    emailRequestCounter += 1;
    try {
      const response = await chromeApi.runtime.sendMessage<
        {
          type: 'GENERATE_EMAIL';
          requestId: number;
          notes: string;
          tone: EmailTone;
          language: string;
        },
        GenerateEmailResponse
      >({
        type: 'GENERATE_EMAIL',
        requestId: emailRequestCounter,
        notes: notes.value,
        tone: toneSelect.value as EmailTone,
        language: 'auto',
      });

      if (!response.ok) {
        if (response.error.code === 'ORIGIN_FORBIDDEN') {
          renderCorsGuidance(emailGuidance, chromeApi.runtime.id);
        }
        emailStatus.textContent = response.error.message;
        return;
      }

      subjectOut.value = response.data.subject;
      bodyOut.value = response.data.body;
      draftResult.style.display = 'block';
      emailStatus.textContent = 'Draft ready.';
    } catch (err) {
      emailStatus.textContent = err instanceof Error ? err.message : 'Draft generation failed.';
    }
  };

  insertBtn.onclick = async () => {
    if (!chromeApi?.tabs) {
      emailStatus.textContent = 'Cannot access the active tab. Use Copy instead.';
      return;
    }
    try {
      const [tab] = await chromeApi.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        emailStatus.textContent = 'No active tab found. Use Copy instead.';
        return;
      }
      type InsertRequest = { type: 'INSERT_EMAIL_DRAFT'; subject: string; body: string };
      type InsertResult = { ok: boolean; data: { subject: boolean; body: boolean } };
      const result = await chromeApi.tabs.sendMessage<InsertRequest, InsertResult | undefined>(
        tab.id,
        {
          type: 'INSERT_EMAIL_DRAFT',
          subject: subjectOut.value,
          body: bodyOut.value,
        },
      );

      const inserted = result?.data;
      if (inserted && inserted.subject && inserted.body) {
        emailStatus.textContent = 'Inserted subject and body into the composer.';
      } else if (inserted?.body) {
        emailStatus.textContent = 'Inserted body. No subject field was found.';
      } else {
        emailStatus.textContent = 'No webmail composer found on this page. Use Copy instead.';
      }
    } catch {
      emailStatus.textContent = 'Could not reach the page. Use Copy instead.';
    }
  };

  copyBtn.onclick = () => {
    const draft = `Subject: ${subjectOut.value}\n\n${bodyOut.value}`;
    void navigator.clipboard.writeText(draft).then(() => {
      copyBtn.textContent = 'Copied!';
      setTimeout(() => {
        copyBtn.textContent = 'Copy';
      }, 1500);
    });
  };

  emailPanel.append(
    notesLabel,
    notes,
    toneLabel,
    toneSelect,
    generateBtn,
    emailStatus,
    emailGuidance,
    draftResult,
  );

  activate('status');
}

initPopup();
