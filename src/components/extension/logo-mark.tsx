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
    viewBox="0 0 32 32"
    width="32"
    height="32"
    className="size-full"
    aria-hidden="true"
  >
    <rect x="0" y="0" width="32" height="32" rx="6" fill="#0B6E5B" />
    <g transform="translate(6, 5) rotate(-3)">
      <rect x="0" y="0" width="18" height="22" rx="1.5" fill="white" />
      <line x1="3" y1="6" x2="15" y2="6" stroke="#7FD4C1" strokeWidth="1" strokeLinecap="round" />
      <line
        x1="3"
        y1="10.5"
        x2="13"
        y2="10.5"
        stroke="#7FD4C1"
        strokeWidth="1"
        strokeLinecap="round"
      />
    </g>
    <g transform="translate(14, 3)">
      <path
        d="M0 0 L16 24"
        stroke="black"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="24" r="1.2" fill="black" />
      <path
        d="M10 8 L14 12 L18 8"
        stroke="black"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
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
