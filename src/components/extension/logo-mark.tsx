import * as React from 'react';
import { cn } from '../../lib/utils.ts';

export interface LogoMarkProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Penpot uses 28px in the toolbar and 32px in settings. */
  size?: 28 | 32;
}

/** Canonical brand mark SVG (green square, paper, black pen). */
const brandMark = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 128 128"
    width="32"
    height="32"
    className="size-full"
    aria-hidden="true"
  >
    <rect x="3" y="3" width="122" height="122" rx="28" fill="#16A34A" />
    <path d="M30 25h52l17 17v61H30z" fill="#FAFCFA" />
    <path d="M82 25v17h17" fill="#CFE8D7" />
    <path d="M42 55h45M42 66h45M42 77h34M42 88h24" stroke="#A5B9AB" strokeWidth="3" strokeLinecap="round" />
    <path d="M36 91 82 45l9 9-46 46-12 5z" fill="#161C19" />
    <path d="m82 45 4-4a6.4 6.4 0 0 1 9 9l-4 4z" fill="#161C19" />
    <path d="m36 91-3 14 12-5" fill="#161C19" />
    <path d="M36 109h14" stroke="#FAFCFA" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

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
      {brandMark}
    </span>
  ),
);
LogoMark.displayName = 'LogoMark';

export { LogoMark };
