import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils.ts';

/**
 * Penpot Skeleton: 10px tall, radius 6, `--muted` fill.
 */
function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('h-2.5 rounded-sm bg-muted', className)} {...props} />;
}

export { Skeleton };
