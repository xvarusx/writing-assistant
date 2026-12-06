import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import { Kbd } from '../ui/kbd.tsx';

export interface Correction {
  value: string;
  /** Short keyboard hint shown at the right of the row. */
  hint?: string;
}

export interface CorrectionMenuProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'onSelect'
> {
  title: string;
  corrections: Correction[];
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  onSelect?: (correction: Correction, index: number) => void;
  onClose?: () => void;
  onAddToDictionary?: () => void;
}

/**
 * Penpot Correction Menu: 260px wide, radius 10, 4px inset.
 *   header 40px with a 6px dot and 12/500 title
 *   32px rows, radius 6, 13/500 active / 13/400 rest, 11px mono hints
 *   30px footer with “Add to dictionary” and ⌘.
 */
const CorrectionMenu = React.forwardRef<HTMLDivElement, CorrectionMenuProps>(
  (
    {
      className,
      title,
      corrections,
      activeIndex = 0,
      onActiveIndexChange,
      onSelect,
      onClose,
      onAddToDictionary,
      ...props
    },
    ref,
  ) => {
    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        onActiveIndexChange?.(Math.min(activeIndex + 1, corrections.length - 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        onActiveIndexChange?.(Math.max(activeIndex - 1, 0));
      } else if (event.key === 'Enter') {
        const correction = corrections[activeIndex];
        if (correction) {
          event.preventDefault();
          onSelect?.(correction, activeIndex);
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
      }
    };

    return (
      <div
        ref={ref}
        className={cn(
          'w-[260px] rounded-lg ring-1 ring-inset ring-border bg-popover p-1 text-popover-foreground',
          className,
        )}
        onKeyDown={handleKeyDown}
        {...props}
      >
        <div className="flex h-10 items-center gap-2 px-2.5">
          <span className="size-1.5 shrink-0 rounded-full bg-destructive" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-12 font-medium leading-normal text-muted-foreground">
            {title}
          </span>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Close corrections"
            onClick={onClose}
            className="text-muted-foreground"
          >
            <X aria-hidden="true" />
          </Button>
        </div>

        <div role="listbox" aria-label={title} className="flex flex-col gap-0">
          {corrections.map((correction, index) => {
            const active = index === activeIndex;
            return (
              <button
                key={`${correction.value}-${String(index)}`}
                type="button"
                role="option"
                aria-selected={active}
                className={cn(
                  'flex h-8 w-full items-center gap-2 rounded-sm px-2.5 text-left text-sm leading-none',
                  'transition-colors duration-150',
                  'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35',
                  active ? 'bg-accent font-medium text-foreground' : 'font-normal text-foreground',
                )}
                onMouseEnter={() => {
                  onActiveIndexChange?.(index);
                }}
                onClick={() => {
                  onSelect?.(correction, index);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{correction.value}</span>
                {correction.hint ? (
                  <span className="shrink-0 font-mono text-11 text-muted-foreground">
                    {correction.hint}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="my-1 h-px w-full bg-border" aria-hidden="true" />

        <div className="flex h-[30px] items-center justify-between px-2.5">
          <button
            type="button"
            className="rounded-sm text-12 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35"
            onClick={onAddToDictionary}
          >
            Add to dictionary
          </button>
          <Kbd>⌘.</Kbd>
        </div>
      </div>
    );
  },
);
CorrectionMenu.displayName = 'CorrectionMenu';

export { CorrectionMenu };
