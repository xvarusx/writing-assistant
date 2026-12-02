import * as React from 'react';
import { cn } from '../../lib/utils.ts';

export interface SuggestionPopoverProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/**
 * Penpot popover shell: 360px wide, radius 10, 1px border, 12px padding.
 * The 336px Suggestion Card sits inside it with 12px on each side.
 */
const SuggestionPopover = React.forwardRef<HTMLDivElement, SuggestionPopoverProps>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex w-[360px] flex-col gap-2 rounded-lg border border-border bg-popover p-3 text-popover-foreground',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  ),
);
SuggestionPopover.displayName = 'SuggestionPopover';

export { SuggestionPopover };
