import * as React from 'react';
import { Copy, MoreHorizontal, RotateCw, X } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert.tsx';
import { Skeleton } from '../ui/skeleton.tsx';

export type SuggestionKind = 'translation' | 'improvement' | 'generation';
export type SuggestionState = 'ready' | 'loading' | 'streaming' | 'error';

const kindTone: Record<SuggestionKind, { dot: string; text: string }> = {
  translation: { dot: 'bg-translation', text: 'text-translation' },
  improvement: { dot: 'bg-improvement', text: 'text-improvement' },
  generation: { dot: 'bg-generation', text: 'text-generation' },
};

export interface SuggestionCardProps extends React.HTMLAttributes<HTMLDivElement> {
  kind?: SuggestionKind;
  kindLabel: string;
  /** Text being replaced. Omitted for a generated draft. */
  original?: string;
  suggestion?: string;
  meta?: string;
  state?: SuggestionState;
  errorMessage?: string;
  onReplace?: () => void;
  onCopy?: () => void;
  onRegenerate?: () => void;
  onMore?: () => void;
  onClose?: () => void;
}

/**
 * Penpot Suggestion Card: 336×190, radius 10, 16px padding.
 *   header: 8px dot + 12/600 kind + 24px close
 *   body:   12/400 muted original, 1px rule, 13/400 suggestion, 11/400 meta
 *   footer: 28px Replace / Copy buttons + 28px icon buttons
 */
const SuggestionCard = React.forwardRef<HTMLDivElement, SuggestionCardProps>(
  (
    {
      className,
      kind = 'translation',
      kindLabel,
      original,
      suggestion,
      meta,
      state = 'ready',
      errorMessage = "Can't reach your local model server. Check the configured endpoint and server status.",
      onReplace,
      onCopy,
      onRegenerate,
      onMore,
      onClose,
      ...props
    },
    ref,
  ) => {
    const tone = kindTone[kind];
    const busy = state === 'loading' || state === 'streaming';

    return (
      <div
        ref={ref}
        className={cn(
          'flex w-[336px] max-w-full flex-col gap-3 rounded-lg bg-card p-4 text-card-foreground ring-1 ring-inset ring-border',
          className,
        )}
        aria-busy={busy || undefined}
        {...props}
      >
        <div className="flex h-6 items-center gap-2">
          <span className={cn('size-2 shrink-0 rounded-full', tone.dot)} aria-hidden="true" />
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-12 font-semibold leading-normal',
              tone.text,
            )}
          >
            {kindLabel}
          </span>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Close suggestion"
            onClick={onClose}
            className="text-muted-foreground"
          >
            <X aria-hidden="true" />
          </Button>
        </div>

        <div className="flex min-h-[72px] flex-col gap-2.5">
          {state === 'loading' ? (
            <div className="flex flex-col gap-2" aria-label="Generating suggestion">
              <Skeleton className="w-full" />
              <Skeleton className="w-[84%]" />
              <Skeleton className="w-[62%]" />
            </div>
          ) : state === 'error' ? (
            <Alert variant="destructive">
              <AlertTitle>Generation failed</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : (
            <>
              {original ? (
                <>
                  <p className="text-12 leading-[1.45] text-muted-foreground">{original}</p>
                  <div className="h-px w-full bg-border" aria-hidden="true" />
                </>
              ) : null}
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {suggestion}
                {state === 'streaming' ? (
                  <span
                    className="ml-0.5 inline-block h-[1em] w-px animate-pulse bg-current align-text-bottom"
                    aria-hidden="true"
                  />
                ) : null}
              </p>
              {meta ? <p className="text-11 leading-tight text-muted-foreground">{meta}</p> : null}
            </>
          )}
        </div>

        <div className="flex h-8 items-center gap-2">
          <Button
            size="xs"
            className="px-4"
            onClick={onReplace}
            disabled={busy || state === 'error'}
          >
            Replace
          </Button>
          <Button
            size="xs"
            variant="outline"
            className="px-4"
            onClick={onCopy}
            disabled={busy || state === 'error'}
          >
            <Copy aria-hidden="true" />
            Copy
          </Button>
          <div className="ml-auto flex items-center gap-2">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Regenerate"
              onClick={onRegenerate}
              disabled={busy}
              className="text-muted-foreground"
            >
              <RotateCw aria-hidden="true" />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="More actions"
              onClick={onMore}
              className="text-muted-foreground"
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    );
  },
);
SuggestionCard.displayName = 'SuggestionCard';

export { SuggestionCard };
