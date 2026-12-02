import * as React from 'react';
import { cn } from '../../lib/utils.ts';

export interface HookChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label?: string;
}

/**
 * Penpot Hook Chip: 116×22, radius 6, generation tint and border, `:::` in
 * 11/700 mono followed by a 12/500 label.
 */
const HookChip = React.forwardRef<HTMLButtonElement, HookChipProps>(
  ({ className, label = 'Generate', ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn(
        'inline-flex h-[22px] min-w-[116px] items-center gap-1 rounded-sm border border-generation/40 bg-generation-bg px-[7px] text-generation',
        'transition-colors duration-150 hover:bg-generation/15',
        'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35',
        'disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span className="font-mono text-11 font-bold leading-none text-generation" aria-hidden="true">
        :::
      </span>
      <span className="text-12 font-medium leading-none text-generation">{label}</span>
    </button>
  ),
);
HookChip.displayName = 'HookChip';

export { HookChip };
