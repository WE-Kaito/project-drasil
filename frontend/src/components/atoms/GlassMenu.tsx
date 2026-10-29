import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useDismiss,
  useFloating,
  useInteractions,
  useListNavigation,
  useRole,
} from '@floating-ui/react';
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { GlassPanel } from './GlassPanel';

export interface GlassMenuEntry {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Thin rule above this entry (legacy contexify `Separator`). */
  separatorBefore?: boolean;
  /** `title` tooltip, e.g. why an entry is disabled. */
  hint?: string;
}

export interface GlassMenuProps {
  open: boolean;
  /** Viewport point the menu opens at (pointer position). */
  x: number;
  y: number;
  onClose: () => void;
  /** Accessible name of the menu. */
  label: string;
  entries: readonly GlassMenuEntry[];
  /** Portal root (an open modal `<dialog>` when the menu belongs to it). */
  root?: HTMLElement | null;
  /** Rendered as `data-scope` on the menu panel (e.g. "board": the UI click sound skips it). */
  scope?: string;
}

export type GlassMenuItemProps = ComponentProps<'button'> & { icon?: ReactNode; active?: boolean };

/** One menu row: label left, icon right (legacy item layout). */
export function GlassMenuItem({ icon, active, className, children, ...props }: GlassMenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      data-active={active}
      className={cn(
        'flex min-h-9 w-full cursor-pointer items-center justify-between gap-4 rounded-md px-3 py-1.5 text-left text-sm outline-none select-none',
        'hover:bg-white/10 data-[active=true]:bg-white/12 disabled:cursor-not-allowed disabled:opacity-40 max-sm:min-h-11',
        className,
      )}
      {...props}
    >
      <span className="min-w-0 truncate">{children}</span>
      {icon && <span className="shrink-0 text-sky-200/90">{icon}</span>}
    </button>
  );
}

/**
 * Own context menu (no contexify): a glass panel at a viewport point, positioned with Floating UI
 * (flip / shift keep it on screen; taller than the free space it scrolls), rendered in a portal. Arrow keys move, Enter / Space select,
 * Escape and outside clicks close; focus moves into the menu and back on close.
 */
export function GlassMenu({ open, x, y, onClose, label, entries, root, scope }: GlassMenuProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const listRef = useRef<(HTMLElement | null)[]>([]);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: (next) => !next && onClose(),
    placement: 'right-start',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(4),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      // A menu taller than the free space (short landscape phones) scrolls inside its panel.
      size({
        padding: 8,
        apply({ availableHeight, elements }) {
          elements.floating.style.maxHeight = `${Math.max(availableHeight, 120)}px`;
        },
      }),
    ],
  });

  useLayoutEffect(() => {
    refs.setPositionReference({
      getBoundingClientRect: () => new DOMRect(x, y, 0, 0),
    });
  }, [refs, x, y]);

  const { getFloatingProps, getItemProps } = useInteractions([
    useDismiss(context),
    useRole(context, { role: 'menu' }),
    useListNavigation(context, {
      listRef,
      activeIndex,
      onNavigate: setActiveIndex,
      loop: true,
      disabledIndices: entries.flatMap((e, i) => (e.disabled ? [i] : [])),
    }),
  ]);

  if (!open) return null;
  return (
    <FloatingPortal root={root ?? undefined}>
      <FloatingFocusManager context={context} initialFocus={0} returnFocus>
        <div
          ref={refs.setFloating}
          style={floatingStyles}
          aria-label={label}
          data-scope={scope}
          className="z-50 flex outline-none"
          {...getFloatingProps()}
        >
          <GlassPanel
            glare={false}
            className="min-h-0 min-w-52 overflow-y-auto overscroll-contain rounded-xl p-1 text-[ghostwhite]"
          >
            {entries.map((entry, i) => (
              <div key={entry.id}>
                {entry.separatorBefore && i > 0 && (
                  <div role="separator" className="mx-2 my-1 h-px bg-[rgba(65,135,211,0.55)]" />
                )}
                <GlassMenuItem
                  icon={entry.icon}
                  active={activeIndex === i}
                  disabled={entry.disabled}
                  title={entry.hint}
                  tabIndex={activeIndex === i ? 0 : -1}
                  ref={(el) => {
                    listRef.current[i] = el;
                  }}
                  {...getItemProps({
                    onClick() {
                      if (entry.disabled) return;
                      onClose();
                      entry.onSelect();
                    },
                  })}
                >
                  {entry.label}
                </GlassMenuItem>
              </div>
            ))}
          </GlassPanel>
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
}
