import * as React from 'react';
import { cn } from '../../lib/utils.ts';
import { FieldBadge, type FieldBadgeProps } from '../extension/field-badge.tsx';
import { HookChip } from '../extension/hook-chip.tsx';
import type { CorrectionMenuProps } from '../extension/correction-menu.tsx';
import type { HookCardProps } from '../extension/hook-card.tsx';
import { CorrectionMenu } from '../extension/correction-menu.tsx';
import { HookCard } from '../extension/hook-card.tsx';

export type InPageMark = 'spelling' | 'translation' | 'improvement';

export interface InPageSegment {
  text: string;
  mark?: InPageMark;
  strong?: boolean;
}

export interface InPageProps extends React.HTMLAttributes<HTMLDivElement> {
  segments: InPageSegment[];
  badges?: Array<{ tone: FieldBadgeProps['tone']; label: string }>;
  chip?: boolean;
  onChip?: () => void;
  menu?: CorrectionMenuProps;
  card?: HookCardProps;
}

const markDecoration: Record<InPageMark, string> = {
  spelling: 'decoration-destructive',
  translation: 'decoration-translation',
  improvement: 'decoration-improvement',
};

/**
 * Penpot in-page boards: a 720×320 host-page frame, 40px padding, a 14px
 * paragraph with wavy underlines, a badge row and an optional 22px hook chip.
 * Overlays sit under the field in document flow instead of floating, so the
 * story stays deterministic without a positioning engine.
 */
const InPage = React.forwardRef<HTMLDivElement, InPageProps>(
  ({ className, segments, badges = [], chip = false, onChip, menu, card, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex w-[720px] flex-col gap-4 rounded-xl ring-1 ring-inset ring-border bg-background p-10 text-foreground',
        className,
      )}
      {...props}
    >
      <div className="flex items-start gap-4">
        <p className="min-w-0 flex-1 text-14 leading-[1.65]">
          {segments.map((segment, index) => (
            <span
              key={`${segment.text}-${String(index)}`}
              className={cn(
                segment.strong && 'font-medium',
                segment.mark &&
                  cn(
                    'underline decoration-wavy decoration-2 underline-offset-[5px]',
                    markDecoration[segment.mark],
                  ),
              )}
            >
              {segment.text}
            </span>
          ))}
        </p>
        {chip ? <HookChip onClick={onChip} className="shrink-0" /> : null}
      </div>

      {badges.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2.5">
          {badges.map((badge) => (
            <FieldBadge key={badge.label} tone={badge.tone}>
              {badge.label}
            </FieldBadge>
          ))}
        </div>
      ) : null}

      {menu ? (
        <div className="flex justify-end">
          <CorrectionMenu {...menu} />
        </div>
      ) : null}

      {card ? <HookCard {...card} className={cn('w-full', card.className)} /> : null}
    </div>
  ),
);
InPage.displayName = 'InPage';

export { InPage };
