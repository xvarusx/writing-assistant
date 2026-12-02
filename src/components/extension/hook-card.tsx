import * as React from 'react';
import { Sparkles, X } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import { Textarea } from '../ui/textarea.tsx';

export interface Tone {
  value: string;
  label: string;
}

const defaultTones: Tone[] = [
  { value: 'neutral', label: 'Neutral' },
  { value: 'warm', label: 'Warm' },
  { value: 'direct', label: 'Direct' },
];

export interface HookCardProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
  onValueChange?: (value: string) => void;
  tones?: Tone[];
  tone?: string;
  onToneChange?: (tone: string) => void;
  onGenerate?: () => void;
  onClose?: () => void;
  generating?: boolean;
  error?: string;
}

/**
 * Penpot Hook Card: 330×250, radius 10, 14px padding.
 *   16px sparkles + 13/600 title + 11/400 meta + close
 *   68px textarea, 20px tone chips, 11/400 hint, 28px Generate button
 */
const HookCard = React.forwardRef<HTMLDivElement, HookCardProps>(
  (
    {
      className,
      value,
      onValueChange,
      tones = defaultTones,
      tone = 'warm',
      onToneChange,
      onGenerate,
      onClose,
      generating = false,
      error,
      ...props
    },
    ref,
  ) => (
    <div
      ref={ref}
      className={cn(
        'flex w-[330px] flex-col gap-3 rounded-lg ring-1 ring-inset ring-border bg-card p-3.5 text-card-foreground',
        className,
      )}
      aria-busy={generating || undefined}
      {...props}
    >
      <div className="flex items-center gap-2">
        <Sparkles className="size-4 shrink-0 text-generation" aria-hidden="true" />
        <span className="text-sm font-semibold leading-normal text-foreground">Generate text</span>
        <span className="ml-auto text-11 leading-tight text-muted-foreground">on your device</span>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Close generator"
          onClick={onClose}
          className="text-muted-foreground"
        >
          <X aria-hidden="true" />
        </Button>
      </div>

      <Textarea
        value={value}
        onChange={(event) => {
          onValueChange?.(event.target.value);
        }}
        placeholder="Ask for a rewrite…"
        aria-label="Prompt"
        className="h-[68px] min-h-[68px] text-12 leading-relaxed"
      />

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tone">
        {tones.map((option) => {
          const active = option.value === tone;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onToneChange?.(option.value);
              }}
              className={cn(
                'inline-flex h-5 items-center rounded-full px-3 text-12 font-medium leading-none',
                'transition-colors duration-150',
                'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35',
                active
                  ? 'bg-foreground text-background'
                  : 'ring-1 ring-inset ring-border bg-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <p
        className={cn(
          'text-11 leading-tight',
          error ? 'text-destructive' : 'text-muted-foreground',
        )}
        role={error ? 'alert' : undefined}
      >
        {error ?? 'Enter to generate · Shift+Enter for newline'}
      </p>

      <div className="mt-auto flex justify-end">
        <Button size="xs" onClick={onGenerate} disabled={generating}>
          {generating ? 'Generating…' : 'Generate'}
        </Button>
      </div>
    </div>
  ),
);
HookCard.displayName = 'HookCard';

export { HookCard };
