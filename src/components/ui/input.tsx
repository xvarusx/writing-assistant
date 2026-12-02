import * as React from 'react';
import { cn } from '../../lib/utils.ts';

/**
 * Penpot Input: 36px tall, radius 6, 1px border, 12px horizontal padding,
 * 13/400 text. Focus draws a 3px ring at 35% opacity.
 */
const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        'flex h-9 w-full rounded-sm border border-input bg-background px-3 py-1 text-sm text-foreground',
        'placeholder:text-muted-foreground',
        'transition-colors duration-150',
        'focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/35',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-destructive/20',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export { Input };
