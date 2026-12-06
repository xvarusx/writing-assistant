import * as React from 'react';
import { cn } from '../../lib/utils.ts';
import { CorrectionMenu, type CorrectionMenuProps } from '../extension/correction-menu.tsx';
import { HookCard, type HookCardProps } from '../extension/hook-card.tsx';
import { SuggestionCard, type SuggestionCardProps } from '../extension/suggestion-card.tsx';

export type FieldPopoverProps = { className?: string } & (
  | { mode: 'correction'; menu: CorrectionMenuProps }
  | { mode: 'suggestion'; card: SuggestionCardProps }
  | { mode: 'generation'; card: HookCardProps }
  | { mode: 'multi'; label?: string; cards: SuggestionCardProps[] }
  | { mode: 'empty'; title: string; description: string }
);

/**
 * Penpot field popovers are 360px wide and anchored under the edited field.
 *
 *   correction  shell 360 with 8px padding, borderless 260px menu stretched
 *   suggestion  360px card with 16px padding
 *   generation  360px hook card with 14px padding
 *   multi       shell 360 with 16px padding around two 336px cards
 */
const FieldPopover = React.forwardRef<HTMLDivElement, FieldPopoverProps>(
  ({ className, ...props }, ref) => {
    if (props.mode === 'correction') {
      return (
        <div
          ref={ref}
          className={cn(
            'w-[360px] rounded-xl ring-1 ring-inset ring-border bg-popover p-2 text-popover-foreground',
            className,
          )}
        >
          <CorrectionMenu
            {...props.menu}
            className={cn('w-full bg-transparent p-0 ring-0', props.menu.className)}
          />
        </div>
      );
    }

    if (props.mode === 'suggestion') {
      return (
        <div
          ref={ref}
          className={cn(
            'flex w-[360px] flex-col gap-3 rounded-xl ring-1 ring-inset ring-border bg-popover p-4 text-popover-foreground',
            className,
          )}
        >
          <SuggestionCard
            {...props.card}
            className={cn('w-[336px] max-w-full', props.card.className)}
          />
        </div>
      );
    }

    if (props.mode === 'generation') {
      return (
        <HookCard
          ref={ref}
          {...props.card}
          className={cn('w-[360px]', props.card.className, className)}
        />
      );
    }

    if (props.mode === 'multi') {
      return (
        <div
          ref={ref}
          className={cn(
            'flex w-[360px] flex-col gap-3 rounded-xl ring-1 ring-inset ring-border bg-popover p-4 text-popover-foreground',
            className,
          )}
        >
          {props.label ? (
            <p className="px-1 text-11 font-semibold uppercase leading-tight tracking-[0.9px] text-muted-foreground">
              {props.label}
            </p>
          ) : null}
          {props.cards.map((card, index) => (
            <SuggestionCard key={`${card.kindLabel}-${String(index)}`} {...card} />
          ))}
        </div>
      );
    }

    return (
      <div
        ref={ref}
        className={cn(
          'flex w-[360px] flex-col items-center justify-center gap-1 rounded-xl ring-1 ring-inset ring-border bg-popover p-3 text-center text-popover-foreground',
          className,
        )}
      >
        <p className="text-sm font-medium text-foreground">{props.title}</p>
        <p className="text-12 leading-normal text-muted-foreground">{props.description}</p>
      </div>
    );
  },
);
FieldPopover.displayName = 'FieldPopover';

export { FieldPopover };
