import type * as React from 'react';
import { Toaster as SonnerToaster, toast } from 'sonner';
import { cn } from '../../lib/utils.ts';

type ToasterProps = React.ComponentProps<typeof SonnerToaster>;

/**
 * Penpot Toast: 320px wide, 64px tall, radius 10, 1px border, 14px padding,
 * title 13/500. Sonner renders in place, so mounting it inside the shadow
 * container keeps the stylesheet and tokens in scope.
 */
function Toaster({ className, toastOptions, ...props }: ToasterProps) {
  return (
    <SonnerToaster
      className={cn('fixed bottom-4 right-4 z-50 flex w-[320px] flex-col gap-2', className)}
      toastOptions={{
        ...toastOptions,
        unstyled: true,
        classNames: {
          toast:
            'flex min-h-16 w-full items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3 text-card-foreground',
          title: 'text-sm font-medium leading-normal',
          description: 'text-12 leading-normal text-muted-foreground',
          actionButton:
            'ml-auto inline-flex h-7 items-center rounded-sm bg-primary px-2.5 text-12 font-medium text-primary-foreground',
          cancelButton:
            'ml-auto inline-flex h-7 items-center rounded-sm bg-secondary px-2.5 text-12 font-medium text-secondary-foreground',
          closeButton: 'text-muted-foreground',
          ...toastOptions?.classNames,
        },
      }}
      {...props}
    />
  );
}

export { Toaster, toast };
