import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';

/**
 * Penpot "Badge" family.
 *
 * Measured spec (Components / Primitives · light):
 *   height 20, radius 999, label 12/500 with 16px line-height, icon 12.
 *   The board draws 9px left / 7px right padding; the written rule says 8px,
 *   so both sides use 8px here.
 */
const badgeVariants = cva(
  [
    'inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5',
    'text-12 font-medium leading-4',
    'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    '[&_svg]:pointer-events-none [&_svg]:size-3 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        translation: 'bg-translation-bg text-translation',
        improvement: 'bg-improvement-bg text-improvement',
        generation: 'bg-generation-bg text-generation',
        destructive: 'bg-destructive-bg text-destructive',
        success: 'bg-success-bg text-success',
        muted: 'bg-muted text-muted-foreground',
        outline: 'bg-transparent text-muted-foreground ring-1 ring-inset ring-border',
        default: 'bg-primary text-primary-foreground',
      },
    },
    defaultVariants: {
      variant: 'translation',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, ...props }, ref) => (
    <span ref={ref} className={cn(badgeVariants({ variant }), className)} {...props} />
  ),
);

Badge.displayName = 'Badge';

export { Badge, badgeVariants };
