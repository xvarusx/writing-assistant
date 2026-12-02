import * as React from 'react';
import { cn } from '../../lib/utils.ts';

/**
 * Penpot Kbd: 20px tall, radius 4, 1px border, 7px horizontal padding,
 * Fira Mono 11/400.
 */
const Kbd = React.forwardRef<HTMLElement, React.HTMLAttributes<HTMLElement>>(
  ({ className, children, ...props }, ref) => (
    <kbd
      ref={ref}
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border border-border bg-muted px-[7px]',
        'font-mono text-11 font-normal leading-none text-muted-foreground',
        className,
      )}
      {...props}
    >
      {children}
    </kbd>
  ),
);
Kbd.displayName = 'Kbd';

export { Kbd };
