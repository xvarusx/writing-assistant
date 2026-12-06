import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { Copy, Play } from 'lucide-react';
import { getChromeApi } from '../lib/runtime.ts';
import { sendRuntimeMessage, sendTabMessage } from '../lib/runtime.ts';
import { DEFAULT_SETTINGS } from '../shared/default.ts';
import type { ConnectionStatus, ExtensionSettings } from '../shared/types.ts';
import type {
  CheckConnectionResponse,
  GenerateEmailResponse,
  GetSettingsResponse,
  PageContextResponse,
  UpdateSettingsResponse,
} from '../shared/messages.ts';
import { Button } from '../components/ui/button.tsx';
import { Input } from '../components/ui/input.tsx';
import { Label } from '../components/ui/label.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs.tsx';
import { Textarea } from '../components/ui/textarea.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select.tsx';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert.tsx';
import { ToolbarPopup, type ToolbarFeatures } from '../components/screens/toolbar-popup.tsx';
import '../styles/globals.css';

type EmailTone = 'professional' | 'friendly' | 'concise';

const featureSettings: Array<{
  feature: keyof ToolbarFeatures;
  key: keyof ExtensionSettings | 'autoCorrectionSettings.enabled';
  label: string;
}> = [
  { feature: 'spelling', key: 'liveSpellingEnabled', label: 'Live spelling' },
  { feature: 'tone', key: 'suggestionsEnabled', label: 'Suggestions' },
  { feature: 'translation', key: 'autoCorrectionSettings.enabled', label: 'Automatic correction' },
  { feature: 'generation', key: 'webmailInsertionEnabled', label: 'Webmail insertion' },
];

function useCopy(): [string | null, (value: string, id: string) => void] {
  const [copied, setCopied] = React.useState<string | null>(null);
  const timeout = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (timeout.current) {
        clearTimeout(timeout.current);
      }
    },
    [],
  );

  const copy = (value: string, id: string): void => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(id);
      if (timeout.current) {
        clearTimeout(timeout.current);
      }
      timeout.current = setTimeout(() => {
        setCopied(null);
      }, 1500);
    });
  };

  return [copied, copy];
}

function CorsGuidance(): React.JSX.Element {
  const [copied, copy] = useCopy();
  const runtimeId = getChromeApi()?.runtime.id ?? '';
  const commands = [
    ...(runtimeId ? [`OLLAMA_ORIGINS="chrome-extension://${runtimeId}"`] : []),
    'OLLAMA_ORIGINS="chrome-extension://*"',
  ];

  return (
    <Alert variant="destructive" className="mt-3">
      <AlertTitle>CORS Configuration Needed</AlertTitle>
      <AlertDescription>
        <p>Ollama rejected the extension origin (HTTP 403). Restart Ollama with one of:</p>
        <div className="mt-2 flex flex-col gap-1.5">
          {commands.map((command) => (
            <div key={command} className="flex items-center gap-1.5">
              <code className="min-w-0 flex-1 break-all rounded-sm bg-background/60 px-1.5 py-1 font-mono text-11">
                {command}
              </code>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  copy(command, command);
                }}
              >
                <Copy aria-hidden="true" />
                {copied === command ? 'Copied!' : 'Copy'}
              </Button>
            </div>
          ))}
        </div>
        <p className="mt-2 text-11">The wildcard may not work on older Ollama versions.</p>
      </AlertDescription>
    </Alert>
  );
}

function StatusPanel(): React.JSX.Element {
  const [settings, setSettings] = React.useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [connection, setConnection] = React.useState<ConnectionStatus | null>(null);
  const [checking, setChecking] = React.useState(true);
  const [statusText, setStatusText] = React.useState('Checking local inference server...');
  const [corsBlocked, setCorsBlocked] = React.useState(false);

  const refresh = React.useCallback(async () => {
    const chromeApi = getChromeApi();
    if (!chromeApi) {
      setStatusText('Extension runtime unavailable.');
      setChecking(false);
      return;
    }
    setChecking(true);
    try {
      const settingsResponse = await sendRuntimeMessage<GetSettingsResponse>({
        type: 'GET_SETTINGS',
      });
      if (settingsResponse.ok) {
        setSettings(settingsResponse.data);
      }

      const response = await sendRuntimeMessage<CheckConnectionResponse>({
        type: 'CHECK_CONNECTION',
      });

      if (!response.ok) {
        setConnection(null);
        setCorsBlocked(response.error.code === 'ORIGIN_FORBIDDEN');
        setStatusText(
          response.error.code === 'ORIGIN_FORBIDDEN'
            ? 'Blocked by the local server CORS policy.'
            : `Error: ${response.error.message}`,
        );
        return;
      }

      setConnection(response.data);
      setCorsBlocked(false);
      if (response.data.connected) {
        setStatusText(
          response.data.hasConfiguredModel
            ? `Connected — ${String(response.data.availableModels.length)} local model(s) available.`
            : 'Connected — configured model is missing; choose one below.',
        );
      } else {
        setStatusText(response.data.error?.message ?? 'Local inference server is not reachable.');
      }
    } catch (error) {
      setConnection(null);
      setStatusText(error instanceof Error ? error.message : 'Connection check failed.');
    } finally {
      setChecking(false);
    }
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const updateSettings = async (partial: Partial<ExtensionSettings>): Promise<void> => {
    const chromeApi = getChromeApi();
    if (!chromeApi) {
      return;
    }
    const response = await sendRuntimeMessage<UpdateSettingsResponse>({
      type: 'UPDATE_SETTINGS',
      settings: partial,
    });
    if (response.ok) {
      setSettings(response.data);
    }
  };

  const features: ToolbarFeatures = {
    spelling: settings.liveSpellingEnabled,
    tone: settings.suggestionsEnabled,
    translation: settings.autoCorrectionSettings.enabled,
    generation: settings.webmailInsertionEnabled,
  };

  const labels = Object.fromEntries(
    featureSettings.map((entry) => [entry.feature, entry.label]),
  ) as Record<keyof ToolbarFeatures, string>;

  const models = connection?.availableModels ?? [];
  const status = checking ? 'connecting' : connection?.connected ? 'connected' : 'disconnected';

  return (
    <div>
      <ToolbarPopup
        className="w-full"
        status={status}
        model={settings.model}
        language="Auto-detect · all supported languages"
        sites={
          settings.excludedDomains.length > 0
            ? `${String(settings.excludedDomains.length)} paused`
            : 'All active'
        }
        features={features}
        featureLabels={labels}
        primaryLabel="Refresh connection"
        onFeatureChange={(feature, value) => {
          const entry = featureSettings.find((candidate) => candidate.feature === feature);
          if (entry?.key === 'autoCorrectionSettings.enabled') {
            void updateSettings({
              autoCorrectionSettings: {
                ...settings.autoCorrectionSettings,
                enabled: value,
              },
            });
          } else if (entry) {
            void updateSettings({ [entry.key]: value } as Partial<ExtensionSettings>);
          }
        }}
        onOpenSites={() => {
          void getChromeApi()?.runtime.openOptionsPage();
        }}
        onSettings={() => {
          void getChromeApi()?.runtime.openOptionsPage();
        }}
        onOpenSettings={() => {
          void getChromeApi()?.runtime.openOptionsPage();
        }}
        onPrimaryAction={() => {
          void refresh();
        }}
      />

      <div className="mt-3 rounded-xl bg-popover p-3 ring-1 ring-inset ring-border">
        <Label htmlFor="local-model">Local model</Label>
        <Select
          value={settings.model}
          disabled={models.length === 0}
          onValueChange={(value) => {
            void updateSettings({ model: value }).then(refresh);
          }}
        >
          <SelectTrigger id="local-model" className="mt-1.5 w-full">
            <SelectValue
              placeholder={models.length === 0 ? 'No local models found' : 'Choose a model'}
            />
          </SelectTrigger>
          <SelectContent>
            {models.map((model) => (
              <SelectItem key={model.name} value={model.name}>
                {model.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="mt-2 text-11 leading-tight text-muted-foreground" role="status">
          {statusText}
        </p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => void refresh()}>
          <Play aria-hidden="true" />
          Refresh connection
        </Button>
      </div>

      {corsBlocked ? <CorsGuidance /> : null}
    </div>
  );
}

function EmailPanel(): React.JSX.Element {
  const [notes, setNotes] = React.useState('');
  const [tone, setTone] = React.useState<EmailTone>('professional');
  const [statusText, setStatusText] = React.useState('');
  const [corsBlocked, setCorsBlocked] = React.useState(false);
  const [generating, setGenerating] = React.useState(false);
  const [draft, setDraft] = React.useState<{ subject: string; body: string } | null>(null);
  const [copied, copy] = useCopy();
  const requestCounter = React.useRef(0);

  const generate = async (): Promise<void> => {
    const chromeApi = getChromeApi();
    if (!chromeApi) {
      setStatusText('Extension runtime unavailable.');
      return;
    }
    setGenerating(true);
    setCorsBlocked(false);
    setDraft(null);
    setStatusText('Generating draft locally...');
    requestCounter.current += 1;
    try {
      const [activeTab] = await chromeApi.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (activeTab?.id !== undefined) {
        try {
          const context = await sendTabMessage<PageContextResponse>(activeTab.id, {
            type: 'GET_PAGE_CONTEXT',
          });
          if (context.ok && context.data.excluded === true) {
            setStatusText('Local Writer is disabled on this site.');
            return;
          }
        } catch {
          // No content script on this tab; the background gate still applies.
        }
      }

      const response = await sendRuntimeMessage<GenerateEmailResponse>({
        type: 'GENERATE_EMAIL',
        requestId: requestCounter.current,
        notes,
        tone,
        language: 'auto',
      });

      if (response.ok) {
        setDraft({ subject: response.data.subject, body: response.data.body });
        setStatusText('Draft ready.');
      } else {
        setCorsBlocked(response.error.code === 'ORIGIN_FORBIDDEN');
        setStatusText(response.error.message);
      }
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : 'Draft generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const insert = async (): Promise<void> => {
    const chromeApi = getChromeApi();
    if (!chromeApi?.tabs || !draft) {
      setStatusText('Cannot access the active tab. Use Copy instead.');
      return;
    }
    try {
      const [tab] = await chromeApi.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        setStatusText('No active tab found. Use Copy instead.');
        return;
      }
      try {
        const context = await sendTabMessage<PageContextResponse>(tab.id, {
          type: 'GET_PAGE_CONTEXT',
        });
        if (context.ok && context.data.excluded === true) {
          setStatusText('Local Writer is disabled on this site.');
          return;
        }
      } catch {
        // Continue; the content script refuses insertion on excluded pages.
      }
      const response = await sendTabMessage<{
        ok?: boolean;
        data?: { subject?: boolean; body?: boolean };
        error?: { message?: string };
      }>(tab.id, {
        type: 'INSERT_EMAIL_DRAFT',
        subject: draft.subject,
        body: draft.body,
      });
      const subjectInserted = response.ok === true && response.data?.subject === true;
      const bodyInserted = response.ok === true && response.data?.body === true;
      if (subjectInserted && bodyInserted) {
        setStatusText('Inserted subject and body into the composer.');
      } else if (bodyInserted) {
        setStatusText('Inserted body. No subject field was found.');
      } else if (subjectInserted) {
        setStatusText('Inserted subject. No message body field was found.');
      } else if (response.error?.message) {
        setStatusText(response.error.message);
      } else {
        setStatusText('No webmail composer found on this page. Use Copy instead.');
      }
    } catch {
      setStatusText('Could not reach the page. Use Copy instead.');
    }
  };

  return (
    <div className="rounded-xl bg-popover p-4 ring-1 ring-inset ring-border">
      <Label htmlFor="email-notes" className="block mb-1.5">
        Your notes (one point per line)
      </Label>
      <Textarea
        id="email-notes"
        className="mt-1 h-[120px]"
        placeholder={'Follow up on the Q3 report\nMention the Friday deadline\nThank the team'}
        value={notes}
        onChange={(event) => {
          setNotes(event.target.value);
        }}
      />

      <Label htmlFor="email-tone" className="block mt-5 mb-1.5">
        Tone
      </Label>
      <Select
        value={tone}
        onValueChange={(value) => {
          setTone(value as EmailTone);
        }}
      >
        <SelectTrigger id="email-tone" className="mt-1.5 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="professional">Professional</SelectItem>
          <SelectItem value="friendly">Friendly</SelectItem>
          <SelectItem value="concise">Concise</SelectItem>
        </SelectContent>
      </Select>

      <Button className="mt-3 w-full" loading={generating} onClick={() => void generate()}>
        {generating ? 'Generating draft locally...' : 'Generate draft'}
      </Button>

      {statusText ? (
        <p className="mt-2 text-12 leading-normal text-muted-foreground" role="status">
          {statusText}
        </p>
      ) : null}
      {corsBlocked ? <CorsGuidance /> : null}

      {draft ? (
        <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
          <Label htmlFor="draft-subject" className="block mb-1.5">
            Subject
          </Label>
          <Input
            id="draft-subject"
            value={draft.subject}
            onChange={(event) => {
              setDraft({ ...draft, subject: event.target.value });
            }}
          />
          <Label htmlFor="draft-body" className="block mt-4 mb-1.5">
            Body
          </Label>
          <Textarea
            id="draft-body"
            className="h-[160px]"
            value={draft.body}
            onChange={(event) => {
              setDraft({ ...draft, body: event.target.value });
            }}
          />
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => void insert()}>
              Insert into webmail
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                copy(`Subject: ${draft.subject}\n\n${draft.body}`, 'draft');
              }}
            >
              <Copy aria-hidden="true" />
              {copied === 'draft' ? 'Copied!' : 'Copy'}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function App(): React.JSX.Element {
  return (
    <div className="w-[340px] bg-background p-3 text-foreground">
      <Tabs defaultValue="status">
        <TabsList>
          <TabsTrigger value="status">Status</TabsTrigger>
          <TabsTrigger value="email">Write Email</TabsTrigger>
        </TabsList>
        <TabsContent value="status">
          <StatusPanel />
        </TabsContent>
        <TabsContent value="email">
          <EmailPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

const rootElement = document.querySelector<HTMLElement>('#app');
if (rootElement) {
  createRoot(rootElement).render(<App />);
}
