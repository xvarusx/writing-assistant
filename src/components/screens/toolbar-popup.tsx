import * as React from 'react';
import { Play, Settings } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import { LogoMark } from '../extension/logo-mark.tsx';
import { StatusRow } from '../extension/status-row.tsx';
import { SwitchRow } from '../extension/switch-row.tsx';

export interface ToolbarFeatures {
  spelling: boolean;
  tone: boolean;
  translation: boolean;
  generation: boolean;
}

export type ToolbarStatus = 'connected' | 'connecting' | 'disconnected';

export interface ToolbarPopupProps extends React.HTMLAttributes<HTMLDivElement> {
  status?: ToolbarStatus;
  model?: string;
  language?: string;
  sites?: string;
  features?: ToolbarFeatures;
  /** Overrides the four switch labels when the screen is bound to real settings. */
  featureLabels?: Partial<Record<keyof ToolbarFeatures, string>>;
  /** Overrides the primary action label (defaults to the connection state). */
  primaryLabel?: string;
  onFeatureChange?: (feature: keyof ToolbarFeatures, value: boolean) => void;
  onOpenLanguage?: () => void;
  onOpenSites?: () => void;
  onSettings?: () => void;
  onPrimaryAction?: () => void;
  onOpenSettings?: () => void;
  version?: string;
}

const defaultFeatures: ToolbarFeatures = {
  spelling: true,
  tone: true,
  translation: false,
  generation: true,
};

const defaultFeatureLabels: Array<[keyof ToolbarFeatures, string]> = [
  ['spelling', 'Spelling'],
  ['tone', 'Tone improvements'],
  ['translation', 'Translation'],
  ['generation', 'Text generation (:::)'],
];

/**
 * Penpot Toolbar popup: 320×520, radius 12, 16px padding.
 *   header 28px mark + 14/600 title + 11/400 status + 28px settings
 *   3 status rows, 4 feature switches, 2 full-width actions, 11px footer
 */
const ToolbarPopup = React.forwardRef<HTMLDivElement, ToolbarPopupProps>(
  (
    {
      className,
      status = 'disconnected',
      model = '—',
      language = 'Auto (EN/FR)',
      sites = '12 active',
      features = defaultFeatures,
      featureLabels,
      primaryLabel,
      onFeatureChange,
      onOpenLanguage,
      onOpenSites,
      onSettings,
      onPrimaryAction,
      onOpenSettings,
      version = 'v0.3.0',
      ...props
    },
    ref,
  ) => (
    <div
      ref={ref}
      className={cn(
        'flex w-[320px] flex-col rounded-xl ring-1 ring-inset ring-border bg-popover px-4 pb-3.5 pt-[14px] text-popover-foreground',
        className,
      )}
      {...props}
    >
      <header className="flex h-7 items-center gap-2">
        <LogoMark />
        <div className="min-w-0 flex-1">
          <p className="truncate text-14 font-semibold leading-tight text-foreground">
            Local Writer
          </p>
          <p
            className={cn(
              'truncate text-11 leading-tight',
              status === 'connected' && 'text-success',
              status === 'connecting' && 'text-warning',
              status === 'disconnected' && 'text-destructive',
            )}
          >
            {status === 'connected'
              ? 'Connected'
              : status === 'connecting'
                ? 'Connecting…'
                : 'Disconnected'}
          </p>
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Settings"
          onClick={onSettings}
          className="text-muted-foreground"
        >
          <Settings aria-hidden="true" />
        </Button>
      </header>

      <div className="mt-2.5 h-px w-full bg-border" aria-hidden="true" />

      <div className="mt-3 flex flex-col gap-1.5">
        <StatusRow
          tone={status === 'connected' ? 'ok' : status === 'connecting' ? 'warn' : 'error'}
          label="Model"
          value={model}
          className="w-full"
        />
        <StatusRow
          tone="idle"
          label="Language"
          value={language}
          chevron
          onClick={onOpenLanguage}
          className="w-full"
        />
        <StatusRow
          tone="idle"
          label="Sites"
          value={sites}
          chevron
          onClick={onOpenSites}
          className="w-full"
        />
      </div>

      <p className="mt-4 text-11 font-semibold uppercase leading-tight tracking-[0.9px] text-muted-foreground">
        Features
      </p>

      <div className="mt-2.5 flex flex-col gap-3.5">
        {defaultFeatureLabels.map(([feature, label]) => (
          <SwitchRow
            key={feature}
            label={featureLabels?.[feature] ?? label}
            checked={features[feature]}
            onCheckedChange={(value) => {
              onFeatureChange?.(feature, value);
            }}
          />
        ))}
      </div>

      <p className="mt-[22px] text-11 font-semibold uppercase leading-tight tracking-[0.9px] text-muted-foreground">
        Actions
      </p>

      <div className="mt-2.5 flex flex-col gap-2">
        <Button onClick={onPrimaryAction}>
          <Play aria-hidden="true" />
          {primaryLabel ?? (status === 'connected' ? 'Test connection' : 'Start Ollama')}
        </Button>
        <Button variant="outline" onClick={onOpenSettings}>
          <Settings aria-hidden="true" />
          Open settings
        </Button>
      </div>

      <footer className="mt-[18px] flex items-center justify-between text-11 leading-tight text-muted-foreground">
        <span className="truncate">Local Writer — On your device</span>
        <span className="shrink-0">{version}</span>
      </footer>
    </div>
  ),
);
ToolbarPopup.displayName = 'ToolbarPopup';

export { ToolbarPopup };
