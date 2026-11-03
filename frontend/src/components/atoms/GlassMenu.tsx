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
import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';
import { GlassPanel } from './GlassPanel';

interface GlassMenuEntryBase {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  /** Thin rule above this entry (legacy contexify `Separator`). */
  separatorBefore?: boolean;
  /** `title` tooltip, e.g. why an entry is disabled. */
  hint?: string;
}

/** A row that runs `onSelect` and closes the menu. */
export interface GlassMenuAction extends GlassMenuEntryBase {
  onSelect: () => void;
  children?: undefined;
}

/** A row that opens a submenu (one level deep) instead of running anything itself. */
export interface GlassMenuSubmenu extends GlassMenuEntryBase {
  children: readonly GlassMenuAction[];
  onSelect?: undefined;
}

export type GlassMenuEntry = GlassMenuAction | GlassMenuSubmenu;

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
  /**
   * Submenus replace the menu content (with a "‹ Back" row) instead of opening beside it: for
   * touch / long-press and compact viewports. Without it a submenu still drills down when there is
   * no room for a side flyout on either side.
   */
  drillDown?: boolean;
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
      {icon && <span className="flex shrink-0 items-center gap-2 text-sky-200/90">{icon}</span>}
    </button>
  );
}

const PANEL_CLASS =
  'min-h-0 min-w-52 overflow-y-auto overscroll-contain rounded-xl p-1 text-[ghostwhite]';

/** Viewport padding and the gap between the menu and its side flyout. */
const PAD = 8;
const GAP = 4;
/** Hover intent: open delay on a submenu row, close delay after leaving it for another row. */
const OPEN_DELAY_MS = 90;
const CLOSE_DELAY_MS = 250;
const BACK_ID = '__back';

const Separator = () => (
  <div role="separator" className="mx-2 my-1 h-px bg-[rgba(65,135,211,0.55)]" />
);

const firstEnabled = (list: readonly GlassMenuEntryBase[]) => {
  const i = list.findIndex((e) => !e.disabled);
  return i === -1 ? null : i;
};

const nextEnabled = (list: readonly GlassMenuEntryBase[], from: number | null, step: 1 | -1) => {
  for (let k = 1; k <= list.length; k++) {
    const i = ((from ?? (step === 1 ? -1 : list.length)) + step * k + list.length) % list.length;
    if (!list[i]!.disabled) return i;
  }
  return null;
};

interface OpenSub {
  id: string;
  mode: 'flyout' | 'drill';
}

interface FlyPos {
  left: number;
  top: number;
  maxHeight?: number;
}

/**
 * Own context menu (no contexify): a glass panel at a viewport point, positioned with Floating UI
 * (flip / shift keep it on screen; taller than the free space it scrolls), rendered in a portal. Arrow keys move, Enter / Space select,
 * Escape and outside clicks close; focus moves into the menu and back on close.
 *
 * An entry with `children` opens a submenu. Pointer / keyboard: a side flyout next to the pane
 * (right, or left when there is no room; never over the parent pane, so one glass layer per
 * pixel), opened by hover, click, Enter or ArrowRight and closed by ArrowLeft / Escape. With
 * `drillDown` (touch, compact) — or when neither side has room — the submenu replaces the pane's
 * content under a "‹ Back" row. Choosing a submenu action closes the whole menu.
 */
export function GlassMenu({
  open,
  x,
  y,
  onClose,
  label,
  entries,
  root,
  scope,
  drillDown = false,
}: GlassMenuProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [sub, setSub] = useState<OpenSub | null>(null);
  const [flyPos, setFlyPos] = useState<FlyPos | null>(null);
  const [flyActive, setFlyActive] = useState<number | null>(null);
  const listRef = useRef<(HTMLElement | null)[]>([]);
  const flyRef = useRef<HTMLDivElement | null>(null);
  const flyItems = useRef<(HTMLElement | null)[]>([]);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const subIndex = sub ? entries.findIndex((e) => e.id === sub.id) : -1;
  const subEntry = subIndex === -1 ? undefined : entries[subIndex];
  const subChildren = subEntry?.children ?? [];
  const drilled = sub?.mode === 'drill' && subEntry !== undefined;
  const flyout = sub?.mode === 'flyout' && subEntry !== undefined;

  const back: GlassMenuAction = { id: BACK_ID, label: 'Back', onSelect: () => {} };
  const shown: readonly GlassMenuEntry[] = drilled
    ? [back, ...subChildren.map((c, i) => (i === 0 ? { ...c, separatorBefore: true } : c))]
    : entries;

  const clearHover = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  };
  useEffect(() => clearHover, []);

  const focusParent = (index: number) => {
    setActiveIndex(index);
    listRef.current[index]?.focus();
  };

  const openSub = (index: number, focusFirst: boolean) => {
    const entry = entries[index];
    if (!entry?.children || entry.disabled) return;
    clearHover();
    if (drillDown) {
      setSub({ id: entry.id, mode: 'drill' });
      const first = firstEnabled(entry.children);
      setActiveIndex(first === null ? 0 : first + 1);
      return;
    }
    if (sub?.id !== entry.id || sub.mode !== 'flyout') {
      setSub({ id: entry.id, mode: 'flyout' });
      setFlyPos(null);
    }
    setActiveIndex(index);
    setFlyActive(focusFirst ? firstEnabled(entry.children) : null);
  };

  /** Back to the first level, focus on the submenu's own row. */
  const closeSub = () => {
    clearHover();
    if (!sub) return;
    setSub(null);
    setFlyPos(null);
    setFlyActive(null);
    if (subIndex !== -1) focusParent(subIndex);
  };

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: (next, _event, reason) => {
      if (next) return;
      // Escape inside a submenu only leaves the submenu.
      if (reason === 'escape-key' && sub) {
        closeSub();
        return;
      }
      onClose();
    },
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

  // Side flyout placement, measured before paint: beside the pane (right, else left), aligned with
  // its row and clamped into the viewport; no room on either side → drill down instead.
  useLayoutEffect(() => {
    if (!flyout || flyPos || !subEntry) return;
    const wrap = refs.floating.current;
    const item = listRef.current[subIndex];
    const panel = item?.closest('[data-menu-panel]');
    const fly = flyRef.current;
    if (!wrap || !item || !panel || !fly) return;
    const w = wrap.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    const it = item.getBoundingClientRect();
    const f = fly.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const right = vw - p.right - GAP - PAD >= f.width;
    const left = p.left - GAP - PAD >= f.width;
    if (!right && !left) {
      setSub({ id: subEntry.id, mode: 'drill' });
      const first = firstEnabled(subChildren);
      setActiveIndex(first === null ? 0 : first + 1);
      return;
    }
    const maxH = vh - 2 * PAD;
    const h = Math.min(f.height, maxH);
    const top = Math.min(Math.max(it.top - GAP, PAD), vh - PAD - h);
    setFlyPos({
      left: right ? p.right + GAP - w.left : p.left - GAP - f.width - w.left,
      top: top - w.top,
      ...(f.height > maxH ? { maxHeight: maxH } : {}),
    });
  }, [flyout, flyPos, refs, subIndex, subEntry, subChildren]);

  // Keyboard focus follows the flyout's active row once it is placed.
  useEffect(() => {
    if (flyPos && flyActive !== null) flyItems.current[flyActive]?.focus();
  }, [flyPos, flyActive]);

  // Drilling in / out moves focus to the new list's active row.
  useEffect(() => {
    if (drilled && activeIndex !== null) listRef.current[activeIndex]?.focus();
  }, [drilled]); // only on drill changes

  listRef.current.length = shown.length;

  const { getFloatingProps, getItemProps } = useInteractions([
    useDismiss(context),
    useRole(context, { role: 'menu' }),
    useListNavigation(context, {
      listRef,
      activeIndex,
      onNavigate: setActiveIndex,
      loop: true,
      disabledIndices: shown.flatMap((e, i) => (e.disabled ? [i] : [])),
    }),
  ]);

  const onFlyKeyDown = (event: KeyboardEvent) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowLeft', 'Escape'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'ArrowLeft' || event.key === 'Escape') return closeSub();
    if (event.key === 'Home') return setFlyActive(firstEnabled(subChildren));
    if (event.key === 'End') return setFlyActive(nextEnabled(subChildren, 0, -1));
    setFlyActive(nextEnabled(subChildren, flyActive, event.key === 'ArrowDown' ? 1 : -1));
  };

  const onRowPointerEnter = (event: PointerEvent, index: number) => {
    if (event.pointerType !== 'mouse' || drillDown || drilled) return;
    const entry = entries[index];
    clearHover();
    if (entry?.children && !entry.disabled) {
      if (sub?.id === entry.id) return;
      hoverTimer.current = setTimeout(() => openSub(index, false), OPEN_DELAY_MS);
    } else if (flyout) {
      hoverTimer.current = setTimeout(() => {
        hoverTimer.current = null;
        setSub(null);
        setFlyPos(null);
        setFlyActive(null);
      }, CLOSE_DELAY_MS);
    }
  };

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
            data-menu-panel
            className={PANEL_CLASS}
            onScroll={() => {
              // The flyout is aligned with its row: a scrolled pane closes it.
              if (flyout) {
                setSub(null);
                setFlyPos(null);
              }
            }}
          >
            {shown.map((entry, i) => {
              const isBack = drilled && i === 0;
              const opensSub = !drilled && entry.children !== undefined;
              const expanded = opensSub && sub?.id === entry.id;
              return (
                <div key={entry.id}>
                  {entry.separatorBefore && i > 0 && <Separator />}
                  <GlassMenuItem
                    icon={
                      isBack ? undefined : opensSub ? (
                        <>
                          {entry.icon}
                          <FontAwesomeIcon
                            icon={faChevronRight}
                            className="text-[0.7em] opacity-80"
                          />
                        </>
                      ) : (
                        entry.icon
                      )
                    }
                    active={activeIndex === i || expanded}
                    disabled={entry.disabled}
                    title={entry.hint}
                    tabIndex={activeIndex === i ? 0 : -1}
                    aria-haspopup={opensSub ? 'menu' : undefined}
                    aria-expanded={opensSub ? expanded : undefined}
                    data-menu-back={isBack || undefined}
                    className={isBack ? 'justify-start text-sky-200/90' : undefined}
                    ref={(el) => {
                      listRef.current[i] = el;
                    }}
                    {...getItemProps({
                      onPointerEnter: (event) => onRowPointerEnter(event, i),
                      onKeyDown(event) {
                        if (opensSub && event.key === 'ArrowRight') {
                          event.preventDefault();
                          openSub(i, true);
                        } else if (drilled && event.key === 'ArrowLeft') {
                          event.preventDefault();
                          closeSub();
                        }
                      },
                      onClick() {
                        if (entry.disabled) return;
                        if (isBack) return closeSub();
                        if (opensSub) return openSub(i, true);
                        onClose();
                        entry.onSelect?.();
                      },
                    })}
                  >
                    {isBack ? (
                      <span className="flex items-center gap-2">
                        <FontAwesomeIcon icon={faChevronLeft} className="text-[0.7em]" />
                        Back
                      </span>
                    ) : (
                      entry.label
                    )}
                  </GlassMenuItem>
                </div>
              );
            })}
          </GlassPanel>
          {flyout && subEntry && (
            <div
              ref={flyRef}
              role="menu"
              aria-label={typeof subEntry.label === 'string' ? subEntry.label : subEntry.id}
              data-submenu={subEntry.id}
              className="absolute top-0 left-0 flex data-[placed=false]:opacity-0"
              data-placed={flyPos !== null}
              style={
                flyPos
                  ? { left: flyPos.left, top: flyPos.top, maxHeight: flyPos.maxHeight }
                  : undefined
              }
              onKeyDown={onFlyKeyDown}
              onPointerEnter={clearHover}
            >
              <GlassPanel glare={false} className={PANEL_CLASS}>
                {subChildren.map((child, i) => (
                  <div key={child.id}>
                    {child.separatorBefore && i > 0 && <Separator />}
                    <GlassMenuItem
                      icon={child.icon}
                      active={flyActive === i}
                      disabled={child.disabled}
                      title={child.hint}
                      tabIndex={flyActive === i ? 0 : -1}
                      ref={(el) => {
                        flyItems.current[i] = el;
                      }}
                      onPointerEnter={() => !child.disabled && setFlyActive(i)}
                      onClick={() => {
                        if (child.disabled) return;
                        onClose();
                        child.onSelect();
                      }}
                    >
                      {child.label}
                    </GlassMenuItem>
                  </div>
                ))}
              </GlassPanel>
            </div>
          )}
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
}
