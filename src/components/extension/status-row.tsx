import * as React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils.ts';

export type StatusTone = 'ok' | 'idle' | 'warn' | 'error';

const dotTone: Record<StatusTone, string> = {
  ok: 'bg-success',
  idle: 'bg-muted-foreground',
  warn: 'bg-warning',
  error: 'bg-destructive',
};

export interface StatusRowProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: StatusTone;
  label: string;
  value: string;
  /** Adds the disclosure chevron and makes the row interactive. */
  chevron?: boolean;
}

/**
 * Penpot Status Row: 260×36, radius 6, 10px inset, 8px dot, 13/400 label,
 * 12/400 value. The board's 52px value box wraps “12 paused”; the value here
 * stays on one line and truncates instead.
 */
const StatusRow = React.forwardRef<HTMLButtonElement, StatusRowProps>(
  ({ className, tone = 'idle', label, value, chevron = false, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      data-slot="status-row"
      className={cn(
        'flex h-9 w-[260px] items-center gap-2 rounded-sm px-2.5 text-left',
        'transition-colors duration-150',
        'hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35',
        'disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span className={cn('size-2 shrink-0 rounded-full', dotTone[tone])} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-sm leading-normal text-foreground">
        {label}
      </span>
      <span className="max-w-[120px] shrink-0 truncate text-12 leading-normal text-muted-foreground">
        {value}
      </span>
      {chevron ? (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      ) : null}
    </button>
  ),
);
StatusRow.displayName = 'StatusRow';

export { StatusRow };
