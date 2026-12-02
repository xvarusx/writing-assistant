import * as React from 'react';
import { MousePointer2 } from 'lucide-react';
import { cn } from '../../lib/utils.ts';

export interface LogoMarkProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Penpot uses 28px in the toolbar and 32px in settings. */
  size?: 28 | 32;
}

const LogoMark = React.forwardRef<HTMLSpanElement, LogoMarkProps>(
  ({ className, size = 28, ...props }, ref) => (
    <span
      ref={ref}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground',
        size === 32 ? 'size-8' : 'size-7',
        className,
      )}
      {...props}
    >
      <MousePointer2 className="size-4" aria-hidden="true" />
    </span>
  ),
);
LogoMark.displayName = 'LogoMark';

export { LogoMark };
