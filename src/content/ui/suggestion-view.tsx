import * as React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import { Button } from '../../components/ui/button.tsx';
import { SuggestionCard } from '../../components/extension/suggestion-card.tsx';
import { SuggestionPopover } from '../../components/extension/suggestion-popover.tsx';
import type { PendingSuggestion } from '../correction-engine.ts';
import type { SerializedError, LanguageCode, SupportedLanguage } from '../../shared/types.ts';
import { getLanguageName } from '../../shared/languages.ts';
import type { TransformAction } from '../../prompts/rewriting.ts';

export interface PendingTransformation {
  originalText: string;
  transformedText: string;
  action: TransformAction;
}

export interface TranslationState {
  originalText: string;
  translatedText: string;
  sourceLanguage: SupportedLanguage;
  targetLanguage: LanguageCode;
  status: 'loading' | 'complete' | 'error';
}

export interface ImprovementState {
  originalText: string;
  improvedText: string;
  language: 'en' | 'fr';
  status: 'loading' | 'complete' | 'error';
}

export type SuggestionKind = 'translation' | 'improvement';
export type ErrorRetryState = 'idle' | 'loading' | 'failed';
export type ErrorLanguage = 'en' | 'fr';

export interface SuggestionViewProps {
  status: 'idle' | 'loading' | 'error';
  loadingLabel: string;
  error: SerializedError | null;
  errorRetryState: ErrorRetryState;
  errorLanguage: ErrorLanguage | null;
  notice: string | null;
  suggestion: PendingSuggestion | null;
  transformation: PendingTransformation | null;
  translation: TranslationState | null;
  improvement: ImprovementState | null;
  undoVisible: boolean;
  isPopoverOpen: boolean;
  isMenuOpen: boolean;
  moreActionsOpen: boolean;
  onTogglePopover: () => void;
  onToggleMenu: () => void;
  onToggleMoreActions: () => void;
  onUndo: () => void;
  onAccept: () => void;
  onReject: () => void;
  onApplyTransformation: () => void;
  onDiscardTransformation: () => void;
  onRetry: () => void;
  onSelectErrorLanguage: (language: ErrorLanguage) => void;
  onDismiss: () => void;
  onTransform: (action: TransformAction) => void;
  onReplace: (kind: SuggestionKind) => void;
  onCopy: (kind: SuggestionKind) => void;
  onRegenerate: (kind: SuggestionKind) => void;
  onFixSpelling: () => void;
  onDraftEmail: () => void;
}

const rewriteActions: Array<{ action: TransformAction; label: string }> = [
  { action: 'make_formal', label: 'Make Formal' },
  { action: 'make_concise', label: 'Make Concise' },
  { action: 'continue_writing', label: 'Continue Writing' },
  { action: 'expand', label: 'Expand Idea' },
];

const moreActions: Array<{ action: TransformAction; label: string }> = [
  { action: 'make_formal', label: 'Make formal' },
  { action: 'make_concise', label: 'Make concise' },
  { action: 'continue_writing', label: 'Continue writing' },
  { action: 'expand', label: 'Expand' },
];

const PillGroup = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <div className="inline-flex h-7 items-center overflow-hidden rounded-full bg-foreground text-background shadow-sm ring-1 ring-inset ring-border">
    {children}
  </div>
);

const pillButton =
  'inline-flex h-7 items-center gap-1.5 whitespace-nowrap px-2.5 text-12 font-medium leading-none transition-colors duration-150 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35';

const LoadingPill = ({ label }: { label: string }): React.JSX.Element => (
  <PillGroup>
    <span className={pillButton} role="status">
      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
      {label}
    </span>
  </PillGroup>
);

const Panel = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <div className="flex w-[360px] max-w-full flex-col gap-2 rounded-xl bg-popover p-3 text-13 leading-normal text-popover-foreground ring-1 ring-inset ring-border">
    {children}
  </div>
);

const PanelHeader = ({
  title,
  onClose,
}: {
  title: string;
  onClose?: () => void;
}): React.JSX.Element => (
  <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
    <span className="text-11 font-semibold uppercase tracking-[0.9px] text-muted-foreground">
      {title}
    </span>
    {onClose ? (
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label="Close suggestions"
        onClick={onClose}
        className="text-muted-foreground"
      >
        <X aria-hidden="true" />
      </Button>
    ) : null}
  </div>
);

const Diff = ({
  original,
  corrected,
}: {
  original: string;
  corrected: string;
}): React.JSX.Element => (
  <div className="flex flex-col gap-1.5">
    <p
      data-slot="suggestion-original"
      className="whitespace-pre-wrap break-words text-12 leading-normal text-muted-foreground line-through"
    >
      {original}
    </p>
    <p
      data-slot="suggestion-corrected"
      className="whitespace-pre-wrap break-words text-13 font-medium leading-normal text-improvement"
    >
      {corrected}
    </p>
  </div>
);

function errorMessage(error: SerializedError | null): string {
  const extensionId = typeof chrome !== 'undefined' && chrome.runtime.id ? chrome.runtime.id : '';
  switch (error?.code) {
    case 'ORIGIN_FORBIDDEN':
      return `CORS 403: Set OLLAMA_ORIGINS="chrome-extension://${extensionId || '*'}" and restart Ollama`;
    case 'CONNECTION_FAILED':
      return 'Ollama server not running. Start it with `ollama serve`, then click Retry.';
    case 'MODEL_NOT_FOUND':
      return (
        error.message ||
        'The configured model is not installed. Pull it with `ollama pull <model>`.'
      );
    default:
      return error?.message || 'Cannot reach local Ollama on 127.0.0.1:11434';
  }
}

interface ErrorPresentation {
  title: string;
  body: string;
  tone: 'warning' | 'destructive';
  showLanguage: boolean;
}

function errorPresentation(
  error: SerializedError | null,
  retryState: ErrorRetryState,
): ErrorPresentation {
  if (error?.code === 'INVALID_INPUT') {
    return {
      title: retryState === 'failed' ? "Still can't detect" : 'Language not detected',
      body:
        retryState === 'failed'
          ? "That didn't work. Choose a language below, or add a few more words and try again."
          : "Couldn't detect the language. Try typing a longer sentence or choose a language manually.",
      tone: 'warning',
      showLanguage: true,
    };
  }

  switch (error?.code) {
    case 'ORIGIN_FORBIDDEN':
      return {
        title: 'Ollama blocked this page',
        body: errorMessage(error),
        tone: 'destructive',
        showLanguage: false,
      };
    case 'CONNECTION_FAILED':
      return {
        title: 'Ollama is offline',
        body: errorMessage(error),
        tone: 'destructive',
        showLanguage: false,
      };
    case 'MODEL_NOT_FOUND':
      return {
        title: 'Model not installed',
        body: errorMessage(error),
        tone: 'destructive',
        showLanguage: false,
      };
    case 'TIMEOUT':
      return {
        title: 'Request timed out',
        body: error.message || 'The model took too long to respond. Try again.',
        tone: 'destructive',
        showLanguage: false,
      };
    case 'DOMAIN_EXCLUDED':
      return {
        title: 'Assistant disabled here',
        body: error.message || 'Local Writer is disabled on this site.',
        tone: 'destructive',
        showLanguage: false,
      };
    default:
      return {
        title: 'Assistant error',
        body: errorMessage(error),
        tone: 'destructive',
        showLanguage: false,
      };
  }
}

const ErrorCard = ({
  error,
  retryState,
  language,
  onSelectLanguage,
  onRetry,
  onDismiss,
}: {
  error: SerializedError | null;
  retryState: ErrorRetryState;
  language: ErrorLanguage | null;
  onSelectLanguage: (language: ErrorLanguage) => void;
  onRetry: () => void;
  onDismiss: () => void;
}): React.JSX.Element => {
  const presentation = errorPresentation(error, retryState);
  const canRetry = presentation.showLanguage || error?.retryable !== false;
  const toneClass =
    presentation.tone === 'warning'
      ? 'bg-warning-bg text-warning'
      : 'bg-destructive-bg text-destructive';

  return (
    <div
      role="alert"
      aria-atomic="true"
      data-slot="error-card"
      className="relative flex w-[320px] max-w-full flex-col gap-2 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-[0_12px_32px_-8px_rgba(10,10,10,0.22),0_2px_8px_rgba(10,10,10,0.08)]"
    >
      <svg
        data-slot="error-arrow"
        aria-hidden="true"
        viewBox="0 0 14 8"
        width="14"
        height="8"
        className="pointer-events-none absolute z-10"
        style={{ top: -8, left: '50%' }}
      >
        <path d="M0 8 L7 0 L14 8 Z" className="fill-popover stroke-border" strokeWidth="1" />
      </svg>

      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
            toneClass,
          )}
        >
          <TriangleAlert className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-13 font-semibold leading-tight text-foreground">
              {presentation.title}
            </h2>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Close"
              onClick={onDismiss}
              className="-mr-1 -mt-1 shrink-0 text-muted-foreground"
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <p className="mt-1 text-12 leading-normal text-muted-foreground">{presentation.body}</p>
        </div>
      </div>

      {presentation.showLanguage ? (
        <div className="flex flex-col gap-1">
          <label htmlFor="lwa-error-language" className="text-11 font-medium text-foreground">
            Language
          </label>
          <div className="relative">
            <select
              id="lwa-error-language"
              data-allow-mousedown="true"
              value={language ?? ''}
              onChange={(event) => {
                const next = event.target.value;
                if (next === 'en' || next === 'fr') {
                  onSelectLanguage(next);
                }
              }}
              className="h-8 w-full appearance-none rounded-sm border border-input bg-background pl-2.5 pr-8 text-12 text-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35"
            >
              <option value="" disabled>
                Choose a language
              </option>
              <option value="en">English</option>
              <option value="fr">French</option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <Button size="xs" variant="outline" onClick={onDismiss}>
          Dismiss
        </Button>
        {canRetry ? (
          <Button
            size="xs"
            onClick={onRetry}
            loading={retryState === 'loading'}
            className="min-w-14"
          >
            {retryState === 'loading' ? 'Retrying…' : 'Retry'}
          </Button>
        ) : null}
      </div>
    </div>
  );
};

/**
 * React view for the content-script suggestion panel. It is a pure function of
 * `SuggestionViewProps`: `SuggestionUI` keeps the state machine, positioning
 * and global listeners, and re-renders this view whenever its state changes.
 */
export function SuggestionView(props: SuggestionViewProps): React.JSX.Element | null {
  const {
    status,
    loadingLabel,
    error,
    notice,
    suggestion,
    transformation,
    translation,
    improvement,
    undoVisible,
    isPopoverOpen,
    isMenuOpen,
    moreActionsOpen,
  } = props;

  if (status === 'loading' && !translation && !improvement) {
    return <LoadingPill label={loadingLabel} />;
  }

  if (status === 'error') {
    return (
      <ErrorCard
        error={error}
        retryState={props.errorRetryState}
        language={props.errorLanguage}
        onSelectLanguage={props.onSelectErrorLanguage}
        onRetry={props.onRetry}
        onDismiss={props.onDismiss}
      />
    );
  }

  if (notice !== null && isPopoverOpen) {
    return (
      <Panel>
        <PanelHeader title="Assistant" onClose={props.onDismiss} />
        <p className="p-3 text-center text-12 leading-normal text-muted-foreground">{notice}</p>
      </Panel>
    );
  }

  if ((translation || improvement) && isPopoverOpen) {
    return (
      <SuggestionPopover>
        <PanelHeader title="Suggestions" onClose={props.onDismiss} />
        {translation ? (
          <SuggestionCard
            kind="translation"
            kindLabel={
              translation.status === 'loading'
                ? 'Translating…'
                : `${getLanguageName(translation.sourceLanguage)} → ${getLanguageName(translation.targetLanguage)}`
            }
            original={translation.originalText}
            suggestion={translation.translatedText}
            state={translation.status === 'loading' ? 'loading' : 'ready'}
            onReplace={() => {
              props.onReplace('translation');
            }}
            onCopy={() => {
              props.onCopy('translation');
            }}
            onRegenerate={() => {
              props.onRegenerate('translation');
            }}
            onMore={props.onToggleMoreActions}
            onClose={props.onDismiss}
          />
        ) : null}
        {improvement ? (
          <SuggestionCard
            kind="improvement"
            kindLabel={
              improvement.status === 'loading'
                ? 'Improving…'
                : `Improved (${getLanguageName(improvement.language)})`
            }
            original={improvement.originalText}
            suggestion={improvement.improvedText}
            state={improvement.status === 'loading' ? 'loading' : 'ready'}
            onReplace={() => {
              props.onReplace('improvement');
            }}
            onCopy={() => {
              props.onCopy('improvement');
            }}
            onRegenerate={() => {
              props.onRegenerate('improvement');
            }}
            onMore={props.onToggleMoreActions}
            onClose={props.onDismiss}
          />
        ) : null}
        <div className="flex flex-col gap-2 border-t border-border pt-2">
          <div>
            <Button size="xs" variant="secondary" onClick={props.onToggleMoreActions}>
              More actions{' '}
              {moreActionsOpen ? (
                <ChevronUp aria-hidden="true" />
              ) : (
                <ChevronDown aria-hidden="true" />
              )}
            </Button>
          </div>
          {moreActionsOpen ? (
            <div className="flex flex-wrap gap-1.5">
              {moreActions.map((item) => (
                <Button
                  key={item.action}
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    props.onTransform(item.action);
                  }}
                >
                  {item.label}
                </Button>
              ))}
              <Button size="xs" variant="outline" onClick={props.onFixSpelling}>
                Fix spelling
              </Button>
              <Button size="xs" variant="outline" onClick={props.onDraftEmail}>
                Draft email
              </Button>
            </div>
          ) : null}
        </div>
      </SuggestionPopover>
    );
  }

  if (translation?.status === 'loading' || improvement?.status === 'loading') {
    const label = [translation ? 'Translation' : null, improvement ? 'Improvement' : null]
      .filter(Boolean)
      .join(' & ');
    return <LoadingPill label={`${label}...`} />;
  }

  const pillGroup = (
    <PillGroup>
      {undoVisible && !suggestion && !transformation ? (
        <button type="button" className={pillButton} onClick={props.onUndo}>
          <RotateCcw className="size-3" aria-hidden="true" />
          Undo
        </button>
      ) : (
        <button type="button" className={pillButton} onClick={props.onTogglePopover}>
          <Sparkles className="size-3" aria-hidden="true" />
          {suggestion ? 'Fixes' : 'Assistant'}
        </button>
      )}
      <span className="h-3.5 w-px bg-background/25" aria-hidden="true" />
      <button
        type="button"
        className={pillButton}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        onClick={props.onToggleMenu}
      >
        Rewrite
        <ChevronDown className="size-3" aria-hidden="true" />
      </button>
    </PillGroup>
  );

  if (isMenuOpen) {
    return (
      <>
        {pillGroup}
        <div
          role="menu"
          className="flex w-[180px] flex-col rounded-lg bg-popover p-1 ring-1 ring-inset ring-border"
        >
          {rewriteActions.map((item) => (
            <button
              key={item.action}
              type="button"
              role="menuitem"
              className="flex h-8 items-center rounded-sm px-2.5 text-left text-12 leading-none text-popover-foreground transition-colors duration-150 hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35"
              onClick={() => {
                props.onTransform(item.action);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </>
    );
  }

  if (transformation && isPopoverOpen) {
    return (
      <>
        {pillGroup}
        <Panel>
          <PanelHeader title={`Rewrite: ${transformation.action.replace('_', ' ')}`} />
          <Diff original={transformation.originalText} corrected={transformation.transformedText} />
          <div className="flex justify-end gap-1.5">
            <Button size="xs" variant="outline" onClick={props.onDiscardTransformation}>
              Discard
            </Button>
            <Button size="xs" onClick={props.onApplyTransformation}>
              Apply
            </Button>
          </div>
        </Panel>
      </>
    );
  }

  if (suggestion && isPopoverOpen) {
    return (
      <>
        {pillGroup}
        <Panel>
          <PanelHeader title={suggestion.model || 'Local AI'} />
          <Diff original={suggestion.originalText} corrected={suggestion.correctedText} />
          <div className="flex justify-end gap-1.5">
            <Button size="xs" variant="outline" onClick={props.onReject}>
              Ignore
            </Button>
            <Button size="xs" onClick={props.onAccept}>
              Accept
            </Button>
          </div>
        </Panel>
      </>
    );
  }

  return pillGroup;
}
