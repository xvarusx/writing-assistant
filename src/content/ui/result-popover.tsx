import * as React from 'react';
import { computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import { Copy, Globe, Loader2, RotateCw, Square, X } from 'lucide-react';
import { Button } from '../../components/ui/button.tsx';
import { cn } from '../../lib/utils.ts';
import type { ActionContext, ResultError, LanguageCode } from '../../shared/types.ts';
import {
  getLanguageDirection,
  isValidLanguageCode,
  SUPPORTED_LANGUAGES,
} from '../../shared/languages.ts';

export type ResultActionType = 'summarize' | 'explain' | 'translate' | 'rewrite' | 'custom_prompt';

function getActionTitle(actionType: ResultActionType): string {
  switch (actionType) {
    case 'summarize':
      return 'Summary';
    case 'explain':
      return 'Explanation';
    case 'translate':
      return 'Translation';
    case 'rewrite':
      return 'Rewrite';
    case 'custom_prompt':
      return 'Result';
    default:
      return 'Result';
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface ResultPopoverProps {
  isOpen: boolean;
  anchorRect: DOMRect | null;
  actionType: ResultActionType;
  actionContext: ActionContext;
  streaming: boolean;
  partialResult: string;
  completeResult: string | null;
  error: ResultError | null;
  interrupted: boolean;
  onCopy: () => void;
  onRetry: () => void;
  onReplace: () => void;
  onStop: () => void;
  onClose: () => void;
  onLanguageChange: (language: LanguageCode) => void;
}

const MENU_GAP = 8;
const VIEWPORT_PADDING = 10;

export function ResultPopover({
  isOpen,
  anchorRect,
  actionType,
  actionContext,
  streaming,
  partialResult,
  completeResult,
  error,
  interrupted,
  onCopy,
  onRetry,
  onReplace,
  onStop,
  onClose,
  onLanguageChange,
}: ResultPopoverProps): React.JSX.Element | null {
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const [animationPhase, setAnimationPhase] = React.useState<
    'hidden' | 'positioning' | 'animating' | 'visible' | 'closing'
  >('hidden');
  const [computedPosition, setComputedPosition] = React.useState<{ x: number; y: number } | null>(
    null,
  );

  const reducedMotion = prefersReducedMotion();

  // Reset animation whenever the popover is reopened.
  React.useEffect(() => {
    if (isOpen) {
      setAnimationPhase('positioning');
      setComputedPosition(null);
    } else {
      setAnimationPhase('hidden');
    }
  }, [isOpen]);

  // Position the popover against the anchor.
  React.useLayoutEffect(() => {
    const popover = popoverRef.current;
    if (!isOpen || !popover || !anchorRect) {
      return;
    }
    const reference = { getBoundingClientRect: () => anchorRect };
    let cancelled = false;
    void computePosition(reference, popover, {
      placement: 'bottom-end',
      strategy: 'fixed',
      middleware: [
        offset(MENU_GAP),
        flip({ fallbackPlacements: ['top-end'], padding: VIEWPORT_PADDING }),
        shift({ padding: VIEWPORT_PADDING, crossAxis: true }),
        size({
          padding: VIEWPORT_PADDING,
          apply({ availableHeight, elements }) {
            const naturalHeight = elements.floating.scrollHeight;
            elements.floating.style.maxHeight =
              naturalHeight > availableHeight ? `${String(Math.max(0, availableHeight))}px` : '';
            elements.floating.style.overflowY =
              naturalHeight > availableHeight ? 'auto' : 'visible';
          },
        }),
      ],
    }).then(({ x, y, placement }) => {
      if (!cancelled) {
        setComputedPosition({ x, y });
        // Determine transform origin based on placement
        const origin = placement.startsWith('top') ? 'bottom' : 'top';
        popover.style.setProperty('--menu-transform-origin', origin);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, anchorRect]);

  // Trigger animation after position is computed
  React.useEffect(() => {
    if (!isOpen || !computedPosition) {
      return;
    }
    setAnimationPhase('animating');
    const rafId = requestAnimationFrame(() => {
      setAnimationPhase('visible');
    });
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isOpen, computedPosition]);

  // Handle closing animation
  React.useEffect(() => {
    if (isOpen || animationPhase === 'hidden') {
      return;
    }
    const popover = popoverRef.current;
    if (!popover) return;

    const handleAnimationEnd = () => {
      popover.removeEventListener('animationend', handleAnimationEnd);
      popover.removeEventListener('transitionend', handleAnimationEnd);
      setAnimationPhase('hidden');
      onClose();
    };

    popover.addEventListener('animationend', handleAnimationEnd);
    popover.addEventListener('transitionend', handleAnimationEnd);

    return () => {
      popover.removeEventListener('animationend', handleAnimationEnd);
      popover.removeEventListener('transitionend', handleAnimationEnd);
    };
  }, [animationPhase, onClose]);

  if (animationPhase === 'hidden') {
    return null;
  }

  const displayText = streaming ? partialResult : (completeResult ?? partialResult);
  const hasContent = displayText.length > 0;
  const showLanguageDropdown = actionType === 'translate' && !streaming && !error;
  const showReplaceButton =
    actionContext.fieldIsEditable && hasContent && !streaming && !actionContext.truncated;

  // Build dynamic language options from SUPPORTED_LANGUAGES
  const targetLanguageOptions = SUPPORTED_LANGUAGES.map((lang) => ({
    value: lang.code,
    label: `${lang.nativeName} (${lang.name})`,
  }));

  const getDirection = (code: LanguageCode | 'auto'): 'ltr' | 'rtl' => {
    return getLanguageDirection(code);
  };

  // Determine CSS classes based on animation phase
  const getPopoverClasses = () => {
    const base =
      'fixed z-50 flex w-[360px] max-w-[calc(100vw-20px)] flex-col rounded-xl border border-border bg-popover text-popover-foreground shadow-xl';
    const reduced = reducedMotion ? 'menu-reduced-motion' : '';

    switch (animationPhase) {
      case 'positioning':
        return cn(base, 'menu-positioned', reduced);
      case 'animating':
        return cn(base, 'menu-animating-in', reduced);
      case 'visible':
        return cn(base, 'menu-visible', reduced);
      case 'closing':
        return cn(base, 'menu-animating-out', reduced);
      default:
        return cn(base, 'menu-positioned', reduced);
    }
  };

  const positionStyle = computedPosition
    ? { left: `${String(computedPosition.x)}px`, top: `${String(computedPosition.y)}px` }
    : { left: 0, top: 0 };

  return (
    <div
      ref={popoverRef}
      data-slot="result-popover"
      className={getPopoverClasses()}
      style={positionStyle}
      role="dialog"
      aria-modal="false"
      aria-label={`${getActionTitle(actionType)} result`}
    >
      <div className="flex items-center justify-between border-b border-border p-4">
        <h2 className="text-13 font-semibold text-popover-foreground">
          {getActionTitle(actionType)}
        </h2>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Close"
          onClick={() => {
            if (animationPhase === 'visible') {
              setAnimationPhase('closing');
            }
          }}
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </Button>
      </div>

      {showLanguageDropdown ? (
        <div className="border-b border-border px-4 py-2">
          <label htmlFor="result-target-language" className="sr-only">
            Target language
          </label>
          <div className="relative">
            <select
              id="result-target-language"
              data-allow-mousedown="true"
              value={actionContext.selectedLanguage ?? 'en'}
              onChange={(event) => {
                const next = event.target.value;
                if (isValidLanguageCode(next)) {
                  onLanguageChange(next);
                }
              }}
              className="h-8 w-full appearance-none rounded-sm border border-input bg-background pl-2.5 pr-8 text-12 text-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35"
            >
              {targetLanguageOptions.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                  dir={getDirection(option.value as LanguageCode)}
                >
                  {option.label}
                </option>
              ))}
            </select>
            <Globe
              className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        </div>
      ) : null}

      <div className="max-h-[60vh] min-h-[120px] flex-1 overflow-y-auto p-4">
        {error ? (
          <div
            className="flex flex-col gap-3 rounded-lg border border-destructive/20 bg-destructive/10 p-3"
            role="alert"
          >
            <div className="flex items-start gap-2">
              <Square className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h3 className="text-12 font-semibold text-destructive">
                  {error.code === 'LANGUAGE_DETECTION_FAILED'
                    ? 'Language not detected'
                    : error.code === 'STREAMING_CANCELLED'
                      ? 'Response interrupted'
                      : 'Error'}
                </h3>
                <p className="mt-1 text-12 text-muted-foreground">{error.message}</p>
                {error.code === 'LANGUAGE_DETECTION_FAILED' &&
                error.manualLanguageSelector === true ? (
                  <div className="mt-3">
                    <label
                      htmlFor="result-error-language"
                      className="mb-1 block text-11 font-medium text-foreground"
                    >
                      Choose language manually
                    </label>
                    <select
                      id="result-error-language"
                      data-allow-mousedown="true"
                      value={actionContext.selectedLanguage ?? 'en'}
                      onChange={(event) => {
                        const next = event.target.value;
                        if (isValidLanguageCode(next)) {
                          onLanguageChange(next);
                        }
                      }}
                      className="h-8 w-full rounded-sm border border-input bg-background px-2.5 text-12 text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35"
                    >
                      {targetLanguageOptions.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                          dir={getDirection(option.value as LanguageCode)}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setAnimationPhase('closing');
                }}
              >
                Dismiss
              </Button>
              {error.retryable ? (
                <Button size="sm" onClick={onRetry}>
                  Retry
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            {streaming ? (
              <div className="mb-3 flex items-center gap-2 text-11 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Streaming...</span>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={onStop}
                  aria-label="Stop streaming"
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Square className="size-3.5" />
                </Button>
              </div>
            ) : null}

            {interrupted && !streaming ? (
              <div className="mb-3 flex items-center gap-2 rounded-sm bg-warning-bg p-2 text-11 text-warning">
                <Square className="size-4 shrink-0 text-warning" aria-hidden="true" />
                <span>Response interrupted</span>
              </div>
            ) : null}

            {hasContent ? (
              <div
                className="whitespace-pre-wrap text-12 leading-relaxed text-popover-foreground"
                data-slot="result-text"
              >
                {displayText}
                {streaming ? (
                  <span
                    className="ml-0.5 inline-block h-[1em] w-px animate-pulse bg-current align-text-bottom"
                    aria-hidden="true"
                  />
                ) : null}
              </div>
            ) : null}

            {!hasContent && !streaming && !interrupted ? (
              <p className="py-8 text-center text-12 text-muted-foreground">No result yet</p>
            ) : null}
          </>
        )}

        {actionContext.truncated ? (
          <div className="mt-3 rounded-sm border border-border bg-muted p-2 text-10 text-muted-foreground">
            Text was truncated to 5000 characters. Only the first part was processed.
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border p-4">
        <Button size="sm" variant="outline" onClick={onCopy} disabled={!hasContent}>
          <Copy className="mr-1.5 size-3.5" aria-hidden="true" />
          Copy
        </Button>
        <Button size="sm" onClick={onRetry} disabled={streaming}>
          {streaming ? (
            <>
              <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
              Retrying...
            </>
          ) : (
            <>
              <RotateCw className="mr-1.5 size-3.5" aria-hidden="true" />
              Retry
            </>
          )}
        </Button>
        {showReplaceButton ? (
          <Button
            size="sm"
            onClick={onReplace}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Replace
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setAnimationPhase('closing');
          }}
          className="ml-auto"
        >
          Close
        </Button>
      </div>
    </div>
  );
}
