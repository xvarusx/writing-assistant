import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';

/**
 * Penpot "Field Badge" family — the in-field status pill.
 *
 * Same 20px height / 8px padding / 12px label as `Badge`, plus a 6px status
 * dot with a 4px gap. The Penpot board puts the dot and the label at the same
 * x offset (so they overlap); this component uses the intended dot → gap →
 * label order.
 */
const fieldBadgeVariants = cva(
  [
    'inline-flex h-5 max-w-full items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5',
    'text-12 font-medium leading-4',
    '[&_svg]:pointer-events-none [&_svg]:size-3 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      tone: {
        translation: 'bg-translation-bg text-translation',
        improvement: 'bg-improvement-bg text-improvement',
        generation: 'bg-generation-bg text-generation',
        destructive: 'bg-destructive-bg text-destructive',
        success: 'bg-success-bg text-success',
        muted: 'bg-muted text-muted-foreground',
      },
    },
    defaultVariants: {
      tone: 'translation',
    },
  },
);

export interface FieldBadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof fieldBadgeVariants> {
  /** Show the status dot. Defaults to true. */
  dot?: boolean;
}

const FieldBadge = React.forwardRef<HTMLSpanElement, FieldBadgeProps>(
  ({ className, tone, dot = true, children, ...props }, ref) => (
    <span ref={ref} className={cn(fieldBadgeVariants({ tone }), className)} {...props}>
      {dot ? (
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      ) : null}
      <span className="truncate">{children}</span>
    </span>
  ),
);

FieldBadge.displayName = 'FieldBadge';

export { FieldBadge, fieldBadgeVariants };
