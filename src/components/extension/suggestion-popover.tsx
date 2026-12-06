import * as React from 'react';
import { cn } from '../../lib/utils.ts';

export interface SuggestionPopoverProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/**
 * Penpot popover shell: 360px wide, radius 12, 1px border, 12px padding.
 * The 336px Suggestion Card sits inside it with 12px on each side.
 */
const SuggestionPopover = React.forwardRef<HTMLDivElement, SuggestionPopoverProps>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex w-[360px] max-w-full flex-col gap-3 rounded-xl bg-popover p-3 text-popover-foreground ring-1 ring-inset ring-border',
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
