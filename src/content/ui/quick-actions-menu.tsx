import * as React from 'react';
import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import { FileText, Languages, MessageSquare, PenTool, Terminal } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import type { RewriteOptionId } from '../../shared/types.ts';

export type QuickActionId = 'summarize' | 'explain' | 'translate' | 'rewrite' | 'custom_prompt';

export interface QuickActionItemState {
  id: QuickActionId;
  enabled: boolean;
  disabledReason?: string;
}

export interface QuickActionsMenuProps {
  isOpen: boolean;
  anchorRect: DOMRect | null;
  itemStates: QuickActionItemState[];
  lastRewriteOption: RewriteOptionId;
  onSelect: (id: QuickActionId) => void;
  onSelectRewrite: (variant: RewriteOptionId) => void;
  onClose: () => void;
}

const MENU_GAP = 8;
const VIEWPORT_PADDING = 10;

const items: Array<{ id: QuickActionId; label: string; icon: React.ReactNode }> = [
  { id: 'summarize', label: 'Summarize', icon: <FileText className="size-4" /> },
  { id: 'explain', label: 'Explain', icon: <MessageSquare className="size-4" /> },
  { id: 'translate', label: 'Translate', icon: <Languages className="size-4" /> },
  { id: 'rewrite', label: 'Rewrite', icon: <PenTool className="size-4" /> },
  { id: 'custom_prompt', label: 'Custom prompt', icon: <Terminal className="size-4" /> },
];

const rewriteVariants: Array<{ id: RewriteOptionId; label: string }> = [
  { id: 'improve_clarity', label: 'Improve clarity' },
  { id: 'fix_grammar', label: 'Fix grammar' },
  { id: 'make_professional', label: 'Make professional' },
  { id: 'shorten', label: 'Shorten' },
  { id: 'expand', label: 'Expand' },
];

function getActiveElement(container: HTMLElement | null): Element | null {
  const root = container?.getRootNode();
  return root instanceof ShadowRoot ? root.activeElement : document.activeElement;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function QuickActionsMenu({
  isOpen,
  anchorRect,
  itemStates,
  lastRewriteOption,
  onSelect,
  onSelectRewrite,
  onClose,
}: QuickActionsMenuProps): React.JSX.Element | null {
  const menuRef = React.useRef<HTMLDivElement>(null);
  const rewriteButtonRef = React.useRef<HTMLButtonElement>(null);
  const [submenuOpen, setSubmenuOpen] = React.useState(false);
  const [animationPhase, setAnimationPhase] = React.useState<
    'hidden' | 'positioning' | 'animating' | 'visible' | 'closing'
  >('hidden');
  const [computedPosition, setComputedPosition] = React.useState<{ x: number; y: number } | null>(
    null,
  );
  const stateMap = React.useMemo(
    () => new Map(itemStates.map((item) => [item.id, item])),
    [itemStates],
  );

  const reducedMotion = prefersReducedMotion();

  // Reset the sub-menu and animation whenever the menu is reopened.
  React.useEffect(() => {
    if (isOpen) {
      setSubmenuOpen(false);
      setAnimationPhase('positioning');
      setComputedPosition(null);
    } else {
      setAnimationPhase('hidden');
    }
  }, [isOpen]);

  // Position the menu against the icon without requiring a Radix trigger.
  React.useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!isOpen || !menu || !anchorRect) {
      return;
    }
    const reference = {
      getBoundingClientRect: () => anchorRect,
    };
    let cancelled = false;
    void computePosition(reference, menu, {
      placement: 'bottom-end',
      strategy: 'fixed',
      middleware: [
        offset(MENU_GAP),
        flip({ fallbackPlacements: ['top-end'], padding: VIEWPORT_PADDING }),
        shift({ padding: VIEWPORT_PADDING, crossAxis: true }),
      ],
    }).then(({ x, y, placement }) => {
      if (!cancelled) {
        setComputedPosition({ x, y });
        // Determine transform origin based on placement
        const origin = placement.startsWith('top') ? 'bottom' : 'top';
        menu.style.setProperty('--menu-transform-origin', origin);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, anchorRect]);

  // Trigger animation after position is computed
  React.useEffect(() => {
    if (!isOpen || !computedPosition) {
      return;
    }
    setAnimationPhase('animating');
    // Use requestAnimationFrame to ensure the browser has painted the positioned element
    const rafId = requestAnimationFrame(() => {
      setAnimationPhase('visible');
    });
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isOpen, computedPosition]);

  // Handle closing animation
  React.useEffect(() => {
    if (isOpen || animationPhase === 'hidden') {
      return;
    }
    // Animation is closing - wait for it to complete
    const menu = menuRef.current;
    if (!menu) return;

    const handleAnimationEnd = () => {
      menu.removeEventListener('animationend', handleAnimationEnd);
      menu.removeEventListener('transitionend', handleAnimationEnd);
      setAnimationPhase('hidden');
      onClose();
    };

    menu.addEventListener('animationend', handleAnimationEnd);
    menu.addEventListener('transitionend', handleAnimationEnd);

    return () => {
      menu.removeEventListener('animationend', handleAnimationEnd);
      menu.removeEventListener('transitionend', handleAnimationEnd);
    };
  }, [animationPhase, onClose]);

  // Move focus to the first enabled item so keyboard users can act immediately.
  React.useEffect(() => {
    if (!isOpen || animationPhase !== 'visible') {
      return;
    }
    const timer = window.setTimeout(() => {
      const menu = menuRef.current;
      if (!menu) {
        return;
      }
      const first = Array.from(
        menu.querySelectorAll<HTMLButtonElement>(
          '[data-menu-root] [role="menuitem"]:not([aria-disabled="true"])',
        ),
      )[0];
      first?.focus({ preventScroll: true });
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, animationPhase]);

  const moveFocus = (delta: 1 | -1): void => {
    const menu = menuRef.current;
    if (!menu) {
      return;
    }
    const scope = submenuOpen
      ? menu.querySelector<HTMLElement>('[data-submenu]')
      : menu.querySelector<HTMLElement>('[data-menu-root]');
    if (!scope) {
      return;
    }
    const buttons = Array.from(
      scope.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled="true"])'),
    );
    if (buttons.length === 0) {
      return;
    }
    const active = getActiveElement(menu);
    const index = buttons.findIndex((button) => button === active);
    const next = (index + delta + buttons.length) % buttons.length;
    buttons[next]?.focus({ preventScroll: true });
  };

  const focusRewriteItem = (): void => {
    rewriteButtonRef.current?.focus({ preventScroll: true });
  };

  const openSubmenu = (): void => {
    setSubmenuOpen(true);
    window.setTimeout(() => {
      const first = menuRef.current?.querySelector<HTMLButtonElement>(
        '[data-submenu] [role="menuitem"]:not([aria-disabled="true"])',
      );
      first?.focus({ preventScroll: true });
    }, 0);
  };

  const handleKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (submenuOpen) {
        setSubmenuOpen(false);
        focusRewriteItem();
      } else {
        // Trigger closing animation
        if (animationPhase === 'visible') {
          setAnimationPhase('closing');
        }
      }
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }

    if (event.key === 'ArrowRight') {
      const active = getActiveElement(menuRef.current);
      if (!submenuOpen && active instanceof HTMLElement && active.dataset['action'] === 'rewrite') {
        event.preventDefault();
        openSubmenu();
      }
      return;
    }

    if (event.key === 'ArrowLeft' && submenuOpen) {
      event.preventDefault();
      setSubmenuOpen(false);
      focusRewriteItem();
    }
  };

  if (animationPhase === 'hidden') {
    return null;
  }

  const renderItem = (item: (typeof items)[number]): React.JSX.Element => {
    const state = stateMap.get(item.id);
    const disabled = state?.enabled === false;
    const isRewrite = item.id === 'rewrite';

    return (
      <button
        key={item.id}
        ref={isRewrite ? rewriteButtonRef : undefined}
        type="button"
        role="menuitem"
        data-action={item.id}
        aria-disabled={disabled ? 'true' : undefined}
        aria-haspopup={isRewrite ? 'menu' : undefined}
        aria-expanded={isRewrite ? submenuOpen : undefined}
        title={disabled ? state.disabledReason : undefined}
        onClick={() => {
          if (disabled) {
            return;
          }
          if (isRewrite) {
            openSubmenu();
            return;
          }
          onSelect(item.id);
        }}
        onMouseEnter={() => {
          if (isRewrite && !disabled) {
            setSubmenuOpen(true);
          }
        }}
        className={cn(
          'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-12 leading-none outline-none transition-colors duration-150',
          disabled
            ? 'cursor-not-allowed opacity-40'
            : 'text-popover-foreground hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/35',
          isRewrite && submenuOpen && !disabled && 'bg-accent',
        )}
      >
        <span className="size-4 shrink-0" aria-hidden="true">
          {item.icon}
        </span>
        <span className="truncate">{item.label}</span>
        {isRewrite ? (
          <span className="ml-auto text-10 text-muted-foreground" aria-hidden="true">
            ▸
          </span>
        ) : null}
      </button>
    );
  };

  // Determine CSS classes based on animation phase
  const getMenuClasses = () => {
    const base =
      'fixed z-50 w-[220px] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-xl';
    const reduced = reducedMotion ? 'menu-reduced-motion' : '';

    switch (animationPhase) {
      case 'positioning':
        return cn(base, 'menu-positioned', reduced);
      case 'animating':
        return cn(base, 'menu-animating-in', reduced);
      case 'visible':
        return cn(base, 'menu-visible', reduced);
      case 'closing':
        return cn(base, 'menu-animating-out', reduced);
      default:
        return cn(base, 'menu-positioned', reduced);
    }
  };

  const positionStyle = computedPosition
    ? { left: `${String(computedPosition.x)}px`, top: `${String(computedPosition.y)}px` }
    : { left: 0, top: 0 };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Quick actions"
      data-slot="quick-actions-menu"
      className={getMenuClasses()}
      style={positionStyle}
      onKeyDown={handleKeyDown}
    >
      <div data-menu-root>
        {items.slice(0, 4).map(renderItem)}
        <div className="my-1 h-px bg-border" role="separator" />
        {items.slice(4).map(renderItem)}
      </div>

      {submenuOpen ? (
        <div
          data-submenu
          role="menu"
          aria-label="Rewrite options"
          className="absolute right-full top-0 mr-1 w-[180px] rounded-lg border border-border bg-popover p-1 shadow-xl"
        >
          {rewriteVariants.map((variant) => (
            <button
              key={variant.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectRewrite(variant.id);
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-12 leading-none outline-none transition-colors duration-150',
                variant.id === lastRewriteOption
                  ? 'bg-accent text-accent-foreground'
                  : 'text-popover-foreground hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/35',
              )}
            >
              <span className="size-4 shrink-0 text-primary" aria-hidden="true">
                {variant.id === lastRewriteOption ? '✓' : ''}
              </span>
              <span className="truncate">{variant.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
