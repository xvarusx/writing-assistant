import * as React from 'react';
import { Archive, ArrowLeft, Bold, Italic, Link, Send, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import { Separator } from '../ui/separator.tsx';

export type InContextVariant = 'gmail-compose' | 'gmail-thread' | 'github-pr';

export interface InContextProps extends React.HTMLAttributes<HTMLDivElement> {
  variant: InContextVariant;
  /** Extension UI (FieldBadge, SuggestionCard, HookCard) placed in the field. */
  children?: React.ReactNode;
}

const frame =
  'flex w-[720px] flex-col overflow-hidden rounded-xl border border-border bg-background text-foreground ring-1 ring-inset ring-border';

const hostText = 'text-14 leading-[1.65]';

/**
 * Storybook-only host-page frames from the Penpot `In-context` boards. They
 * show the extension UI inside a realistic Gmail / GitHub surface; nothing in
 * these frames ships to the content script.
 */
const InContext = React.forwardRef<HTMLDivElement, InContextProps>(
  ({ className, variant, children, ...props }, ref) => {
    if (variant === 'github-pr') {
      return (
        <div ref={ref} className={cn(frame, className)} {...props}>
          <header className="flex h-12 items-center gap-2 border-b border-border px-5">
            <span className="size-2 rounded-full bg-success" aria-hidden="true" />
            <span className="text-14 font-semibold">Improve onboarding copy</span>
            <span className="text-12 text-muted-foreground">#128</span>
            <span className="ml-auto text-12 text-muted-foreground">Open</span>
          </header>
          <div className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2 text-12 text-muted-foreground">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-muted text-11 font-semibold">
                OW
              </span>
              <span>oussema commented 2 minutes ago</span>
            </div>
            <div className="rounded-lg border border-border p-4">
              <p className={hostText}>
                Thanks for the quick turnaround, I will review the draft this afternoon.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">{children}</div>
            </div>
          </div>
        </div>
      );
    }

    if (variant === 'gmail-thread') {
      return (
        <div ref={ref} className={cn(frame, className)} {...props}>
          <header className="flex h-12 items-center gap-2 border-b border-border px-5">
            <ArrowLeft className="size-4 text-muted-foreground" aria-hidden="true" />
            <Archive className="size-4 text-muted-foreground" aria-hidden="true" />
            <Trash2 className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="ml-2 truncate text-14 font-semibold">Draft review for Tuesday</span>
          </header>
          <div className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-improvement-bg text-12 font-semibold text-improvement">
                JD
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-13 font-medium">Jane Doe</p>
                <p className="text-11 text-muted-foreground">to me · 09:41</p>
              </div>
            </div>
            <p className={hostText}>
              Merci pour ta réactivité, je relis le brouillon cet après-midi.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">{children}</div>
          </div>
        </div>
      );
    }

    return (
      <div ref={ref} className={cn(frame, className)} {...props}>
        <header className="flex h-11 items-center gap-2 border-b border-border px-5">
          <span className="text-13 font-medium">New message</span>
          <span className="ml-auto text-11 text-muted-foreground">Draft saved</span>
        </header>
        <div className="flex flex-col gap-2 px-5 py-3 text-13">
          <p className="text-muted-foreground">
            To <span className="ml-2 text-foreground">jane@example.com</span>
          </p>
          <Separator />
          <p className="text-muted-foreground">
            Subject <span className="ml-2 text-foreground">Draft review for Tuesday</span>
          </p>
        </div>
        <div className="flex flex-col gap-3 px-5 pb-4">
          <p className={hostText}>
            Thanks for the quick turnaround, I will review the draft this afternoon.
          </p>
          <div className="flex flex-wrap items-start gap-2.5">{children}</div>
        </div>
        <footer className="flex items-center gap-1 border-t border-border px-4 py-2">
          <Button size="sm" className="mr-2">
            <Send aria-hidden="true" />
            Send
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Bold">
            <Bold aria-hidden="true" />
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Italic">
            <Italic aria-hidden="true" />
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Insert link">
            <Link aria-hidden="true" />
          </Button>
        </footer>
      </div>
    );
  },
);
InContext.displayName = 'InContext';

export { InContext };
