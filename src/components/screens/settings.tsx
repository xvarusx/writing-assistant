import * as React from 'react';
import { ChevronDown, Copy, Play, Plus, Trash2, Upload, X } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import { Badge } from '../ui/badge.tsx';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Slider } from '../ui/slider.tsx';
import { Switch } from '../ui/switch.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs.tsx';
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group.tsx';
import { LogoMark } from '../extension/logo-mark.tsx';
import { StatusRow } from '../extension/status-row.tsx';
import { SwitchRow } from '../extension/switch-row.tsx';
import type { ToolbarFeatures } from './toolbar-popup.tsx';

export type SettingsTab = 'general' | 'model' | 'sites' | 'dictionary';
export type SettingsBehavior = 'underlines' | 'chip' | 'autoOpen' | 'sound';
export type SettingsBackend = 'ollama' | 'lmstudio';

export interface SitePermission {
  host: string;
  enabled: boolean;
}

export interface SettingsProps extends React.HTMLAttributes<HTMLDivElement> {
  defaultTab?: SettingsTab;
  defaultLanguage?: string;
  defaultFeatures?: ToolbarFeatures;
  defaultBehavior?: Record<SettingsBehavior, boolean>;
  defaultBackend?: SettingsBackend;
  endpoint?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  connection?: { connected: boolean; value: string };
  sites?: SitePermission[];
  dictionary?: string[];
  onFeatureChange?: (feature: keyof ToolbarFeatures, value: boolean) => void;
  onBehaviorChange?: (behavior: SettingsBehavior, value: boolean) => void;
  onBackendChange?: (backend: SettingsBackend) => void;
  onSiteChange?: (host: string, enabled: boolean) => void;
  onDictionaryRemove?: (word: string) => void;
  onAddSite?: () => void;
  onDisableAllSites?: () => void;
  onAddWord?: (word: string) => void;
  onExport?: () => void;
  onImport?: () => void;
  onClearDictionary?: () => void;
  onTestConnection?: () => void;
  onCancel?: () => void;
  onSave?: () => void;
  onClose?: () => void;
}

const defaultFeatures: ToolbarFeatures = {
  spelling: true,
  tone: true,
  translation: false,
  generation: true,
};

const defaultBehavior: Record<SettingsBehavior, boolean> = {
  underlines: true,
  chip: true,
  autoOpen: false,
  sound: false,
};

const defaultSites: SitePermission[] = [
  { host: 'mail.google.com', enabled: true },
  { host: 'outlook.live.com', enabled: true },
  { host: 'github.com', enabled: true },
  { host: 'docs.google.com', enabled: false },
  { host: 'office.com', enabled: false },
  { host: 'slack.com', enabled: true },
  { host: 'notion.so', enabled: true },
  { host: 'linkedin.com', enabled: false },
];

const defaultDictionary = [
  'LocalWriter',
  'Ollama',
  'qwen2.5',
  'LMStudio',
  'ShadowDOM',
  ':::',
  'webmail',
];

const featureRows: Array<[keyof ToolbarFeatures, string]> = [
  ['spelling', 'Spelling & grammar'],
  ['tone', 'Tone improvements'],
  ['translation', 'Translation suggestions'],
  ['generation', 'Text generation (:::)'],
];

const behaviorRows: Array<[SettingsBehavior, string]> = [
  ['underlines', 'Show inline underlines'],
  ['chip', 'Show ::: trigger chip'],
  ['autoOpen', 'Auto-open popover on focus'],
  ['sound', 'Play sound on correction'],
];

const SectionLabel = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <p className="text-11 font-semibold uppercase leading-tight tracking-[0.9px] text-muted-foreground">
    {children}
  </p>
);

const FieldLabel = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <p className="text-12 font-medium leading-tight text-foreground">{children}</p>
);

/**
 * Penpot Settings: 560×580, radius 12, 20px padding.
 * Four tabs, a 520×32 track with 26px triggers, 12px labels, 36px inputs,
 * 20px switches and a 36px Cancel / Save footer.
 */
const Settings = React.forwardRef<HTMLDivElement, SettingsProps>(
  (
    {
      className,
      defaultTab = 'general',
      defaultLanguage = 'auto',
      defaultFeatures: initialFeatures = defaultFeatures,
      defaultBehavior: initialBehavior = defaultBehavior,
      defaultBackend = 'ollama',
      endpoint = 'http://localhost:11434',
      model = 'qwen2.5:7b',
      maxTokens = 2048,
      temperature = 0.3,
      connection = { connected: true, value: 'Connected' },
      sites: initialSites = defaultSites,
      dictionary: initialDictionary = defaultDictionary,
      onFeatureChange,
      onBehaviorChange,
      onBackendChange,
      onSiteChange,
      onDictionaryRemove,
      onAddSite,
      onDisableAllSites,
      onAddWord,
      onExport,
      onImport,
      onClearDictionary,
      onTestConnection,
      onCancel,
      onSave,
      onClose,
      ...props
    },
    ref,
  ) => {
    const [features, setFeatures] = React.useState(initialFeatures);
    const [behavior, setBehavior] = React.useState(initialBehavior);
    const [sites, setSites] = React.useState(initialSites);
    const [dictionary, setDictionary] = React.useState(initialDictionary);
    const [word, setWord] = React.useState('');

    const toggleFeature = (feature: keyof ToolbarFeatures, value: boolean): void => {
      setFeatures((current) => ({ ...current, [feature]: value }));
      onFeatureChange?.(feature, value);
    };

    const toggleBehavior = (item: SettingsBehavior, value: boolean): void => {
      setBehavior((current) => ({ ...current, [item]: value }));
      onBehaviorChange?.(item, value);
    };

    const toggleSite = (host: string, enabled: boolean): void => {
      setSites((current) =>
        current.map((site) => (site.host === host ? { ...site, enabled } : site)),
      );
      onSiteChange?.(host, enabled);
    };

    const removeWord = (target: string): void => {
      setDictionary((current) => current.filter((item) => item !== target));
      onDictionaryRemove?.(target);
    };

    const addWord = (): void => {
      const next = word.trim();
      if (!next) {
        return;
      }
      setDictionary((current) => [...current, next]);
      onAddWord?.(next);
      setWord('');
    };

    return (
      <div
        ref={ref}
        className={cn(
          'flex min-h-[580px] w-[560px] flex-col rounded-xl ring-1 ring-inset ring-border bg-card p-5 text-card-foreground',
          className,
        )}
        {...props}
      >
        <header className="flex min-h-8 items-center gap-2.5">
          <LogoMark size={32} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-16 font-semibold leading-tight text-foreground">
              Local Writer Settings
            </p>
            <p className="truncate text-12 leading-tight text-muted-foreground">
              All processing happens on your device. No data leaves your browser.
            </p>
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Close settings"
            onClick={onClose}
            className="text-muted-foreground"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <Tabs defaultValue={defaultTab} className="mt-4 flex flex-1 flex-col">
          <TabsList>
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="model">Model</TabsTrigger>
            <TabsTrigger value="sites">Sites</TabsTrigger>
            <TabsTrigger value="dictionary">Dictionary</TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="flex flex-1 flex-col">
            <SectionLabel>Language</SectionLabel>
            <ToggleGroup
              type="single"
              defaultValue={defaultLanguage}
              className="mt-2.5"
              aria-label="Language"
            >
              <ToggleGroupItem value="auto">Auto-detect</ToggleGroupItem>
              <ToggleGroupItem value="en">English</ToggleGroupItem>
              <ToggleGroupItem value="fr">Français</ToggleGroupItem>
            </ToggleGroup>
            <p className="mt-3 text-12 leading-normal text-muted-foreground">
              Language affects spelling, tone, and translation suggestions.
            </p>

            <div className="mt-3">
              <SectionLabel>Features</SectionLabel>
            </div>
            <div className="mt-2.5 flex flex-col gap-3.5">
              {featureRows.map(([feature, label]) => (
                <SwitchRow
                  key={feature}
                  label={label}
                  checked={features[feature]}
                  onCheckedChange={(value) => {
                    toggleFeature(feature, value);
                  }}
                />
              ))}
            </div>

            <div className="mt-4">
              <SectionLabel>Behavior</SectionLabel>
            </div>
            <div className="mt-2.5 flex flex-col gap-3.5">
              {behaviorRows.map(([item, label]) => (
                <SwitchRow
                  key={item}
                  label={label}
                  checked={behavior[item]}
                  onCheckedChange={(value) => {
                    toggleBehavior(item, value);
                  }}
                />
              ))}
            </div>
          </TabsContent>

          <TabsContent value="model" className="flex flex-1 flex-col">
            <SectionLabel>Backend</SectionLabel>
            <ToggleGroup
              type="single"
              defaultValue={defaultBackend}
              className="mt-2.5"
              aria-label="Backend"
              onValueChange={(value) => {
                if (value) {
                  onBackendChange?.(value as SettingsBackend);
                }
              }}
            >
              <ToggleGroupItem value="ollama">Ollama</ToggleGroupItem>
              <ToggleGroupItem value="lmstudio">LM Studio</ToggleGroupItem>
            </ToggleGroup>

            <div className="mt-3.5">
              <FieldLabel>Ollama endpoint</FieldLabel>
            </div>
            <Input
              defaultValue={endpoint}
              aria-label="Ollama endpoint"
              className="mt-2 w-[260px]"
            />
            <p className="mt-3 text-11 leading-tight text-muted-foreground">
              Default: http://localhost:11434
            </p>

            <div className="mt-3">
              <FieldLabel>Model</FieldLabel>
            </div>
            <div className="mt-2 flex items-center gap-2.5">
              <div className="relative">
                <Input defaultValue={model} aria-label="Model" className="w-[260px] pr-9" />
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
              <Button variant="outline" className="w-[100px]">
                <Plus aria-hidden="true" />
                Pull…
              </Button>
            </div>

            <div className="mt-3.5">
              <FieldLabel>Max tokens</FieldLabel>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <Slider
                defaultValue={[maxTokens]}
                max={4096}
                step={64}
                aria-label="Max tokens"
                className="w-[240px]"
              />
              <span className="w-10 shrink-0 text-12 tabular-nums text-muted-foreground">
                {maxTokens}
              </span>
            </div>

            <div className="mt-3.5">
              <FieldLabel>Temperature</FieldLabel>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <Slider
                defaultValue={[temperature * 10]}
                max={20}
                step={1}
                aria-label="Temperature"
                className="w-[240px]"
              />
              <span className="w-10 shrink-0 text-12 tabular-nums text-muted-foreground">
                {temperature.toFixed(1)}
              </span>
            </div>

            <div className="mt-3">
              <StatusRow
                tone={connection.connected ? 'ok' : 'error'}
                label="Connection"
                value={connection.value}
                className="w-full"
              />
            </div>
            <div className="mt-2.5">
              <Button variant="secondary" onClick={onTestConnection}>
                <Play aria-hidden="true" />
                Test connection
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="sites" className="flex flex-1 flex-col">
            <SectionLabel>Site permissions</SectionLabel>
            <p className="mt-2.5 text-12 leading-normal text-muted-foreground">
              Toggle Local Writer on specific sites. 12 sites are paused.
            </p>

            <div className="mt-3 flex flex-col gap-3.5">
              {sites.map((site) => (
                <div key={site.host} className="flex h-5 items-center gap-2">
                  <Switch
                    checked={site.enabled}
                    onCheckedChange={(value) => {
                      toggleSite(site.host, value);
                    }}
                    aria-label={site.host}
                  />
                  <span className="min-w-0 flex-1 truncate text-12 font-medium leading-none text-foreground">
                    {site.host}
                  </span>
                  <Badge variant={site.enabled ? 'success' : 'muted'}>
                    {site.enabled ? 'Active' : 'Paused'}
                  </Badge>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-2.5">
              <Button variant="outline" className="w-[140px]" onClick={onAddSite}>
                <Plus aria-hidden="true" />
                Add site…
              </Button>
              <Button variant="ghost" className="w-[140px]" onClick={onDisableAllSites}>
                <X aria-hidden="true" />
                Disable all
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="dictionary" className="flex flex-1 flex-col">
            <SectionLabel>Personal dictionary</SectionLabel>
            <p className="mt-2.5 text-12 leading-normal text-muted-foreground">
              Words added here won’t be flagged as spelling mistakes.
            </p>

            <div className="mt-3 flex items-center gap-2.5">
              <Input
                value={word}
                onChange={(event) => {
                  setWord(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addWord();
                  }
                }}
                placeholder="Add a word…"
                aria-label="Add a word"
                className="w-[300px]"
              />
              <Button className="w-[90px]" onClick={addWord}>
                Add
              </Button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {dictionary.map((entry) => (
                <span
                  key={entry}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-muted pl-2.5 pr-1 text-12 leading-none text-foreground"
                >
                  {entry}
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Remove ${entry}`}
                    onClick={() => {
                      removeWord(entry);
                    }}
                    className="text-muted-foreground"
                  >
                    <X aria-hidden="true" />
                  </Button>
                </span>
              ))}
            </div>

            <div className="mt-6">
              <SectionLabel>Import / export</SectionLabel>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <Button variant="outline" className="w-[140px]" onClick={onExport}>
                <Copy aria-hidden="true" />
                Export JSON
              </Button>
              <Button variant="outline" className="w-[140px]" onClick={onImport}>
                <Upload aria-hidden="true" />
                Import…
              </Button>
              <Button variant="destructive" className="w-[140px]" onClick={onClearDictionary}>
                <Trash2 aria-hidden="true" />
                Clear all
              </Button>
            </div>
          </TabsContent>

          <div className="mt-auto">
            <div className="mt-4 h-px w-full bg-border" aria-hidden="true" />
            <div className="mt-2 flex justify-end gap-1.5">
              <Button variant="ghost" onClick={onCancel}>
                Cancel
              </Button>
              <Button onClick={onSave}>Save changes</Button>
            </div>
          </div>
        </Tabs>
      </div>
    );
  },
);
Settings.displayName = 'Settings';

export { Settings };
