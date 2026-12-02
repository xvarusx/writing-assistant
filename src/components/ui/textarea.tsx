import * as React from 'react';
import { cn } from '../../lib/utils.ts';

/**
 * Penpot Textarea: 68px minimum height, radius 6, 1px border, 12px horizontal
 * padding, 13/400 text at 1.5 line-height.
 */
const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[68px] w-full rounded-sm border border-input bg-background px-3 py-2 text-sm text-foreground',
      'placeholder:text-muted-foreground',
      'transition-colors duration-150',
      'focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35',
      'disabled:cursor-not-allowed disabled:opacity-50',
      'aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-destructive/20',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export { Textarea };
