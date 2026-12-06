import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { Play, Plus, X, RotateCw } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { normalizeDictionaryWord } from '../shared/dictionary.ts';
import { normalizeDomainEntry } from '../shared/domains.ts';
import { getChromeApi } from '../lib/runtime.ts';
import { sendRuntimeMessage } from '../lib/runtime.ts';
import { DEFAULT_MODEL_ENDPOINTS, DEFAULT_SETTINGS } from '../shared/default.ts';
import type { ExtensionSettings, SupportedLanguage, LanguageCode, ModelProvider } from '../shared/types.ts';
import { useSettingsDraft } from './use-settings-draft.ts';
import {
  SUPPORTED_LANGUAGES,
  getLanguageName,
  getLanguageNativeName,
} from '../shared/languages.ts';
import type {
  CheckConnectionResponse,
  DictionaryResponse,
  GetSettingsResponse,
  UpdateSettingsResponse,
} from '../shared/messages.ts';
import { Button } from '../components/ui/button.tsx';
import { Input } from '../components/ui/input.tsx';
import { Label } from '../components/ui/label.tsx';
import { Slider } from '../components/ui/slider.tsx';
import { StatusRow } from '../components/extension/status-row.tsx';
import { SwitchRow } from '../components/extension/switch-row.tsx';
import { LogoMark } from '../components/extension/logo-mark.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs.tsx';
import { Textarea } from '../components/ui/textarea.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select.tsx';
import '../styles/globals.css';

type OptionsTab = 'general' | 'model' | 'sites' | 'dictionary' | 'translation';

const MODEL_PROVIDER_LABELS: Record<ModelProvider, string> = {
  ollama: 'Ollama',
  vllm: 'vLLM',
  'lm-studio': 'LM Studio',
  'llama.cpp': 'llama.cpp',
};

const SectionLabel = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <p className="text-11 font-semibold uppercase leading-tight tracking-[0.9px] text-muted-foreground">
    {children}
  </p>
);

function SliderField({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}): React.JSX.Element {
  return (
    <div className="mt-3.5">
      <Label>{label}</Label>
      <div className="mt-2.5 flex items-center gap-2.5">
        <Slider
          min={min}
          max={max}
          step={step}
          value={[value]}
          onValueChange={(values) => {
            const next = values[0];
            if (typeof next === 'number') {
              onChange(next);
            }
          }}
          aria-label={label}
          className="w-[240px]"
        />
        <span className="w-16 shrink-0 text-12 tabular-nums text-muted-foreground">
          {format ? format(value) : value}
        </span>
      </div>
    </div>
  );
}

function OptionsApp(): React.JSX.Element {
  const [tab, setTab] = React.useState<OptionsTab>('general');
  const [tabRestored, setTabRestored] = React.useState(false);
  const [models, setModels] = React.useState<string[]>([]);
  const [dictionary, setDictionary] = React.useState<string[]>([]);
  const [word, setWord] = React.useState('');
  const [domain, setDomain] = React.useState('');

  React.useEffect(() => {
    let cancelled = false;
    const restoreTab = async (): Promise<void> => {
      const storage = getChromeApi()?.storage.local;
      if (storage) {
        try {
          const stored = await storage.get('options.activeTab');
          const candidate = stored['options.activeTab'];
          if (!cancelled && typeof candidate === 'string'
            && ['general', 'model', 'sites', 'dictionary', 'translation'].includes(candidate)) {
            setTab(candidate as OptionsTab);
          }
        } catch {
          // Keep General selected when extension storage is unavailable.
        }
      }
      if (!cancelled) {
        setTabRestored(true);
      }
    };
    void restoreTab();
    return () => { cancelled = true; };
  }, []);

  React.useEffect(() => {
    if (!tabRestored) {
      return;
    }
    const storage = getChromeApi()?.storage.local;
    if (storage) {
      void storage.set({ 'options.activeTab': tab }).catch(() => undefined);
    }
  }, [tab, tabRestored]);
  const [connection, setConnection] = React.useState<{ connected: boolean; value: string }>({
    connected: false,
    value: 'Not checked yet',
  });

  const saveToStore = React.useCallback(
    async (settings: ExtensionSettings): Promise<ExtensionSettings> => {
      const response = await sendRuntimeMessage<UpdateSettingsResponse>({
        type: 'UPDATE_SETTINGS',
        settings,
      });
      if (!response.ok) {
        throw new Error(response.error.message);
      }
      return response.data;
    },
    [],
  );

  const reloadFromStore = React.useCallback(async (): Promise<ExtensionSettings> => {
    const response = await sendRuntimeMessage<GetSettingsResponse>({ type: 'GET_SETTINGS' });
    if (!response.ok) {
      throw new Error(response.error.message);
    }
    return response.data;
  }, []);

  const draftController = useSettingsDraft(DEFAULT_SETTINGS, {
    save: saveToStore,
    reload: reloadFromStore,
  });
  const { draft, dirty, saving, error, notice, savedAt } = draftController.getState();

  const patch = (partial: Parameters<typeof draftController.edit>[0]): void => {
    draftController.edit(partial);
  };

  React.useEffect(() => {
    if (!dirty || saving || error !== null) {
      return;
    }
    const timeout = window.setTimeout(() => {
      void draftController.save();
    }, 700);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [draft, dirty, saving, error, draftController]);

  React.useEffect(() => {
    if (error !== null) {
      toast.error(error);
    }
  }, [error]);

  const checkConnection = React.useCallback(async (endpointOverride?: string) => {
    const chromeApi = getChromeApi();
    if (!chromeApi) {
      return;
    }
    try {
      const response = await sendRuntimeMessage<CheckConnectionResponse>({
        type: 'CHECK_CONNECTION',
        ...(endpointOverride ? { endpoint: endpointOverride } : {}),
      });
      if (response.ok) {
        setModels(response.data.availableModels.map((model) => model.name));
        setConnection({
          connected: response.data.connected,
          value: response.data.connected
            ? `Connected — ${String(response.data.availableModels.length)} model(s)`
            : (response.data.error?.message ?? 'Not reachable'),
        });
      } else {
        setModels([]);
        setConnection({ connected: false, value: response.error.message });
      }
    } catch (connectionError) {
      setModels([]);
      setConnection({
        connected: false,
        value:
          connectionError instanceof Error ? connectionError.message : 'Connection check failed.',
      });
    }
  }, []);

  React.useEffect(() => {
    const chromeApi = getChromeApi();
    const load = async (): Promise<void> => {
      if (!chromeApi) {
        draftController.setError('Extension runtime unavailable; settings were not saved.');
        return;
      }
      try {
        draftController.reset(await reloadFromStore());
      } catch (loadError) {
        draftController.setError(
          loadError instanceof Error ? loadError.message : 'Could not load settings.',
        );
      }
      const dictionaryResponse = await sendRuntimeMessage<DictionaryResponse>({
        type: 'GET_DICTIONARY',
      });
      if (dictionaryResponse.ok) {
        setDictionary(dictionaryResponse.data.words);
      }
      await checkConnection();
    };
    void load();
  }, [checkConnection, draftController, reloadFromStore]);

  // Adopt clean external changes; keep unsaved edits and show a notice otherwise.
  React.useEffect(() => {
    const chromeApi = getChromeApi();
    if (!chromeApi?.storage.onChanged) {
      return;
    }
    const listener = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string,
    ) => {
      const settingsChanged =
        (areaName === 'sync' && changes['settings.sync'] !== undefined) ||
        (areaName === 'local' && changes['settings.local'] !== undefined);
      if (settingsChanged) {
        void draftController.refreshFromExternalChange();
      }
    };
    chromeApi.storage.onChanged.addListener(listener);
    return () => {
      chromeApi.storage.onChanged.removeListener(listener);
    };
  }, [draftController]);

  const save = async (): Promise<void> => {
    await draftController.save();
  };

  const testBackend = async (): Promise<void> => {
    await save();
    for (let attempt = 0; attempt < 100 && draftController.getState().saving; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 50));
    }
    const latest = draftController.getState();
    if (latest.error !== null || latest.dirty || latest.saving) {
      setConnection({
        connected: false,
        value: latest.error ?? 'Save settings before testing the backend.',
      });
      return;
    }
    await checkConnection(draft.ollamaEndpoint.trim() || undefined);
  };

  const addDomain = (): void => {
    const value = normalizeDomainEntry(domain);
    if (value === null || draft.excludedDomains.includes(value)) {
      return;
    }
    patch({ excludedDomains: [...draft.excludedDomains, value] });
    setDomain('');
  };

  const dictionaryAction = async (
    type: 'ADD_DICTIONARY_WORD' | 'REMOVE_DICTIONARY_WORD',
    value: string,
  ) => {
    const chromeApi = getChromeApi();
    if (!chromeApi) {
      return;
    }
    const word = type === 'ADD_DICTIONARY_WORD' ? normalizeDictionaryWord(value) : value;
    if (word === null) {
      return;
    }
    const response = await sendRuntimeMessage<DictionaryResponse>({ type, word });
    if (response.ok) {
      setDictionary(response.data.words);
    }
  };

  const siteOverrides = Object.entries(draft.liveSpellingSiteOverrides);

  return (
    <div className="min-h-screen bg-background px-4 py-6 text-foreground sm:px-6">
      <div className="mx-auto flex min-h-[640px] w-full max-w-[760px] flex-col rounded-xl bg-card p-5 text-card-foreground ring-1 ring-inset ring-border sm:p-6">
        <header className="flex min-h-8 items-center gap-2.5">
          <LogoMark size={32} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-16 font-semibold leading-tight">Local Writer Settings</p>
            <p className="truncate text-12 leading-tight text-muted-foreground">
              All processing happens on your device. No data leaves your browser.
            </p>
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Close settings"
            className="text-muted-foreground"
            onClick={() => {
              window.close();
            }}
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            setTab(value as OptionsTab);
          }}
          className="mt-4 flex flex-1 flex-col"
        >
          <TabsList>
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="model">Model</TabsTrigger>
            <TabsTrigger value="sites">Sites</TabsTrigger>
            <TabsTrigger value="dictionary">Dictionary</TabsTrigger>
            <TabsTrigger value="translation">Translation</TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="flex flex-1 flex-col">
            <SwitchRow
              label="Enable the writing assistant"
              checked={draft.enabled}
              onCheckedChange={(value) => {
                patch({ enabled: value });
              }}
              className="mb-4"
            />

            <div className="mt-2 rounded-lg border border-border bg-muted/30 p-3">
              <SectionLabel>Writing language</SectionLabel>
              <p className="mt-1.5 text-12 leading-normal text-muted-foreground">
                Language is detected automatically for every field. Corrections and writing tools
                work across all supported languages without a per-language restriction.
              </p>
            </div>

            <div className="mt-4">
              <SectionLabel>Features</SectionLabel>
            </div>
            <div className="mt-2.5 flex flex-col gap-3.5">
              <SwitchRow
                label="Live spelling underline"
                checked={draft.liveSpellingEnabled}
                onCheckedChange={(value) => {
                  patch({ liveSpellingEnabled: value });
                }}
              />
              <SwitchRow
                label="Translation & improvement suggestions"
                checked={draft.suggestionsEnabled}
                onCheckedChange={(value) => {
                  patch({ suggestionsEnabled: value });
                }}
              />
              <SwitchRow
                label="Automatic correction while typing"
                checked={draft.autoCorrectionSettings.enabled}
                onCheckedChange={(value) => {
                  patch({
                    autoCorrectionSettings: {
                      ...draft.autoCorrectionSettings,
                      enabled: value,
                    },
                  });
                }}
              />
              <SwitchRow
                label="Webmail insertion"
                checked={draft.webmailInsertionEnabled}
                onCheckedChange={(value) => {
                  patch({ webmailInsertionEnabled: value });
                }}
              />
              <SwitchRow
                label="Notify when insertion falls back to copy"
                checked={draft.webmailInsertionFallbackNotify}
                onCheckedChange={(value) => {
                  patch({ webmailInsertionFallbackNotify: value });
                }}
              />
            </div>
          </TabsContent>

          <TabsContent value="model" className="flex flex-1 flex-col">
            <SectionLabel>Inference backend</SectionLabel>
            <div className="mt-2.5 max-w-[440px]">
              <Label htmlFor="model-provider">Provider</Label>
              <Select
                value={draft.modelProvider ?? 'ollama'}
                onValueChange={(value) => {
                  const nextProvider = value as ModelProvider;
                  const currentProvider = draft.modelProvider ?? 'ollama';
                  const currentDefault = DEFAULT_MODEL_ENDPOINTS[currentProvider];
                  patch({
                    modelProvider: nextProvider,
                    ollamaEndpoint: draft.ollamaEndpoint === currentDefault
                      ? DEFAULT_MODEL_ENDPOINTS[nextProvider]
                      : draft.ollamaEndpoint,
                  });
                  setModels([]);
                  setConnection({ connected: false, value: 'Connection not checked' });
                }}
              >
                <SelectTrigger id="model-provider" className="mt-2 w-full">
                  <SelectValue placeholder="Select inference backend" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(MODEL_PROVIDER_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="mt-4 max-w-[440px]">
              <Label htmlFor="endpoint">{MODEL_PROVIDER_LABELS[draft.modelProvider ?? 'ollama']} endpoint</Label>
            </div>
            <Input
              id="endpoint"
              value={draft.ollamaEndpoint}
              onChange={(event) => {
                patch({ ollamaEndpoint: event.target.value });
              }}
              className="mt-2 w-full max-w-[440px]"
            />
            <p className="mt-2 max-w-[440px] text-11 leading-normal text-muted-foreground">
              Default: {DEFAULT_MODEL_ENDPOINTS[draft.modelProvider ?? 'ollama']}. Ollama uses its
              native API; vLLM, LM Studio and llama.cpp use an OpenAI-compatible /v1 API endpoint.
            </p>

            <div className="mt-3">
              <Label htmlFor="model-select">Writing model</Label>
            </div>
            <div className="mt-2 flex items-center gap-2.5">
              <Select
                value={draft.model}
                disabled={models.length === 0}
                onValueChange={(value) => {
                  patch({ model: value });
                }}
              >
                <SelectTrigger id="model-select" className="w-full max-w-[440px]">
                  <SelectValue placeholder="No models found" />
                </SelectTrigger>
                <SelectContent>
                  {models.map((model) => (
                    <SelectItem key={model} value={model}>
                      {model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Input
              aria-label="Or type a model name"
              placeholder="Or type a model name"
              value={draft.model}
              onChange={(event) => {
                patch({ model: event.target.value });
              }}
              className="mt-2 w-full max-w-[440px]"
            />

            <div className="mt-3">
              <Label htmlFor="translation-model-select">Translation model</Label>
            </div>
            <div className="mt-2 flex items-center gap-2.5">
              <Select
                value={draft.translationModel}
                disabled={models.length === 0}
                onValueChange={(value) => {
                  patch({ translationModel: value });
                }}
              >
                <SelectTrigger id="translation-model-select" className="w-[260px]">
                  <SelectValue placeholder="No models found" />
                </SelectTrigger>
                <SelectContent>
                  {models.map((model) => (
                    <SelectItem key={model} value={model}>
                      {model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Input
              aria-label="Or type a translation model name"
              placeholder="Or type a translation model name"
              value={draft.translationModel}
              onChange={(event) => {
                patch({ translationModel: event.target.value });
              }}
              className="mt-2 w-[260px]"
            />

            <div className="mt-4">
              <SectionLabel>Performance</SectionLabel>
            </div>
            <SliderField
              label="Debounce delay (ms)"
              min={0}
              max={10000}
              step={100}
              value={draft.debounceMs}
              onChange={(value) => {
                patch({ debounceMs: value });
              }}
              format={(value) => `${String(value)} ms`}
            />
            <SliderField
              label="Minimum text length"
              min={1}
              max={500}
              step={1}
              value={draft.minTextLength}
              onChange={(value) => {
                patch({ minTextLength: value });
              }}
            />
            <SliderField
              label="Context window (num_ctx)"
              min={512}
              max={8192}
              step={256}
              value={draft.numCtx}
              onChange={(value) => {
                patch({ numCtx: value });
              }}
            />
            <SliderField
              label="Temperature"
              min={0}
              max={20}
              step={1}
              value={Math.round(draft.temperature * 10)}
              onChange={(value) => {
                patch({ temperature: value / 10 });
              }}
              format={(value) => (value / 10).toFixed(1)}
            />
            <SliderField
              label="Request timeout (ms)"
              min={1000}
              max={120000}
              step={1000}
              value={draft.requestTimeoutMs}
              onChange={(value) => {
                patch({ requestTimeoutMs: value });
              }}
              format={(value) => `${String(value)} ms`}
            />

            <div className="mt-4">
              <StatusRow
                tone={connection.connected ? 'ok' : 'error'}
                label="Connection"
                value={connection.value}
                className="w-full"
              />
            </div>
            <div className="mt-2.5">
              <Button
                variant="secondary"
                onClick={() => {
                  void testBackend();
                }}
              >
                <Play aria-hidden="true" />
                Test connection
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="sites" className="flex flex-1 flex-col">
            <SectionLabel>Excluded domains</SectionLabel>
            <p className="mt-2.5 text-12 leading-normal text-muted-foreground">
              The assistant stays inactive on these domains.
            </p>
            <div className="mt-3 flex items-center gap-2.5">
              <Input
                value={domain}
                placeholder="example.com"
                aria-label="Add an excluded domain"
                onChange={(event) => {
                  setDomain(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addDomain();
                  }
                }}
                className="w-[300px]"
              />
              <Button className="w-[90px]" onClick={addDomain}>
                <Plus aria-hidden="true" />
                Add
              </Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {draft.excludedDomains.map((host) => (
                <span
                  key={host}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-muted pl-2.5 pr-1 text-12 leading-none"
                >
                  {host}
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Remove ${host}`}
                    className="text-muted-foreground"
                    onClick={() => {
                      patch({
                        excludedDomains: draft.excludedDomains.filter((item) => item !== host),
                      });
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </span>
              ))}
              {draft.excludedDomains.length === 0 ? (
                <p className="text-12 text-muted-foreground">No excluded domains.</p>
              ) : null}
            </div>

            {siteOverrides.length > 0 ? (
              <>
                <div className="mt-5">
                  <SectionLabel>Live spelling site overrides</SectionLabel>
                </div>
                <div className="mt-2.5 flex flex-col gap-3.5">
                  {siteOverrides.map(([host, enabled]) => (
                    <SwitchRow
                      key={host}
                      label={host}
                      checked={enabled}
                      onCheckedChange={(value) => {
                        patch({
                          liveSpellingSiteOverrides: {
                            ...draft.liveSpellingSiteOverrides,
                            [host]: value,
                          },
                        });
                      }}
                    />
                  ))}
                </div>
              </>
            ) : null}

            <div className="mt-5">
              <SectionLabel>Excluded CSS selectors</SectionLabel>
            </div>
            <Textarea
              aria-label="Excluded CSS selectors"
              placeholder={'.secret-input\n#private-field'}
              className="mt-2.5 h-[96px]"
              value={draft.excludedSelectors.join('\n')}
              onChange={(event) => {
                patch({
                  excludedSelectors: event.target.value
                    .split('\n')
                    .map((selector) => selector.trim())
                    .filter(Boolean),
                });
              }}
            />
          </TabsContent>

          <TabsContent value="dictionary" className="flex flex-1 flex-col">
            <SectionLabel>Personal dictionary</SectionLabel>
            <p className="mt-2.5 text-12 leading-normal text-muted-foreground">
              Words added here won’t be flagged as spelling mistakes.
            </p>
            <div className="mt-3 flex items-center gap-2.5">
              <Input
                value={word}
                placeholder="Add a word…"
                aria-label="Add a word"
                onChange={(event) => {
                  setWord(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    const value = word.trim();
                    if (value) {
                      void dictionaryAction('ADD_DICTIONARY_WORD', value);
                      setWord('');
                    }
                  }
                }}
                className="w-[300px]"
              />
              <Button
                className="w-[90px]"
                onClick={() => {
                  const value = word.trim();
                  if (value) {
                    void dictionaryAction('ADD_DICTIONARY_WORD', value);
                    setWord('');
                  }
                }}
              >
                Add
              </Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {dictionary.map((entry) => (
                <span
                  key={entry}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-muted pl-2.5 pr-1 text-12 leading-none"
                >
                  {entry}
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Remove ${entry}`}
                    className="text-muted-foreground"
                    onClick={() => {
                      void dictionaryAction('REMOVE_DICTIONARY_WORD', entry);
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </span>
              ))}
              {dictionary.length === 0 ? (
                <p className="text-12 text-muted-foreground">No custom words yet.</p>
              ) : null}
            </div>
          </TabsContent>

          <TabsContent value="translation" className="flex flex-1 flex-col">
            <SectionLabel>Source language</SectionLabel>
            <p className="mt-2 text-12 leading-normal text-muted-foreground">
              The language to translate from. Auto-detect will identify the source language
              automatically.
            </p>
            <div className="mt-2.5">
              <Label htmlFor="translation-source-language">Translate from</Label>
              <Select
                value={draft.translationSettings.sourceLanguage}
                onValueChange={(value: SupportedLanguage) => {
                  patch({
                    translationSettings: {
                      ...draft.translationSettings,
                      sourceLanguage: value,
                    },
                  });
                }}
              >
                <SelectTrigger id="translation-source-language" className="mt-2 w-full max-w-[440px]">
                  <SelectValue placeholder="Select source language" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto-detect</SelectItem>
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <SelectItem key={lang.code} value={lang.code} dir={lang.direction}>
                      {lang.nativeName} ({lang.name})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="mt-4">
              <SectionLabel>Target language</SectionLabel>
            </div>
            <p className="mt-2 text-12 leading-normal text-muted-foreground">
              The language to translate into.
            </p>
            <div className="mt-2.5">
              <Label htmlFor="translation-target-language">Translate to</Label>
              <Select
                value={draft.translationSettings.targetLanguage}
                onValueChange={(value: LanguageCode) => {
                  patch({
                    translationSettings: {
                      ...draft.translationSettings,
                      targetLanguage: value,
                    },
                  });
                }}
              >
                <SelectTrigger id="translation-target-language" className="w-full mt-2 w-[260px]">
                  <SelectValue placeholder="Select target language" />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <SelectItem key={lang.code} value={lang.code} dir={lang.direction}>
                      {lang.nativeName} ({lang.name})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="mt-4">
              <SectionLabel>Swap languages</SectionLabel>
            </div>
            <p className="mt-2 text-12 leading-normal text-muted-foreground">
              Swap source and target languages. Disabled when source is Auto-detect.
            </p>
            <div className="mt-2.5">
              <Button
                variant="outline"
                className="w-[260px]"
                onClick={() => {
                  const current = draft.translationSettings;
                  if (current.sourceLanguage !== 'auto') {
                    patch({
                      translationSettings: {
                        ...current,
                        sourceLanguage: current.targetLanguage,
                        targetLanguage: current.sourceLanguage,
                      },
                    });
                  }
                }}
                disabled={draft.translationSettings.sourceLanguage === 'auto'}
              >
                <RotateCw className="mr-1.5 size-3.5" aria-hidden="true" />
                Swap
              </Button>
            </div>

            <div className="mt-4">
              <SectionLabel>Recently used target languages</SectionLabel>
            </div>
            <p className="mt-2 text-12 leading-normal text-muted-foreground">
              Quick access to your most recently used target languages.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {draft.translationSettings.recentlyUsedTargets.map((lang) => (
                <Button
                  key={lang}
                  variant="outline"
                  size="sm"
                  className="text-11"
                  onClick={() => {
                    const current = draft.translationSettings;
                    patch({
                      translationSettings: {
                        ...current,
                        targetLanguage: lang,
                        recentlyUsedTargets: [
                          lang,
                          ...current.recentlyUsedTargets.filter((l) => l !== lang),
                        ].slice(0, 5),
                      },
                    });
                  }}
                >
                  {getLanguageNativeName(lang)} ({getLanguageName(lang)})
                </Button>
              ))}
              {!draft.translationSettings.recentlyUsedTargets.length && (
                <p className="text-12 text-muted-foreground">No recently used languages yet.</p>
              )}
            </div>
          </TabsContent>

          <div className="mt-auto">
            <div className="mt-4 h-px w-full bg-border" aria-hidden="true" />
            {error !== null ? (
              <p role="alert" className="mt-2 text-12 leading-normal text-destructive">
                {error}
              </p>
            ) : null}
            <div className="mt-2 flex items-center justify-between gap-1.5">
              <p className="text-12 text-muted-foreground" role="status">
                {saving ? 'Saving…' : (notice ?? (dirty ? 'Unsaved changes' : (savedAt > 0 ? 'All changes saved' : '')))}
              </p>
              <div className="flex gap-1.5">
                <Button
                  variant="ghost"
                  disabled={!dirty || saving}
                  onClick={() => {
                    draftController.discard();
                  }}
                >
                  Discard
                </Button>
                <Button onClick={() => void save()} disabled={!dirty || saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </div>
          </div>
        </Tabs>
      </div>
      <Toaster position="bottom-right" />
    </div>
  );
}

const rootElement = document.querySelector<HTMLElement>('#app');
if (rootElement) {
  createRoot(rootElement).render(<OptionsApp />);
}
