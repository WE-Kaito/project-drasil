import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { GlassButton } from './GlassButton';
import { GlassPanel } from './GlassPanel';

export interface GlassDialogProps {
  /** Panel surface, see `GlassPanel`. Default `blue`. */
  tone?: 'blue' | 'neutral' | 'dark';
  open: boolean;
  /** Called on Escape, backdrop click and the close button. */
  onClose: () => void;
  /** Id of the element that names the dialog. */
  labelledBy?: string;
  /** The dialog's name when nothing visible names it (`bare` windows). */
  label?: string;
  /**
   * `true`: no panel, no top row, no close button: the child is the dialog's own surface (its one
   * glass layer) and brings its close button, e.g. a `GlassWindow` (the lobby's deck list, human
   * 2027-01-01). Escape and a backdrop press still close. Default `false`.
   */
  bare?: boolean;
  className?: string;
  /** Left side of the top row, on the same row as the close button (which stays right). */
  header?: ReactNode;
  /**
   * Maximum width: `md` 28rem (default), `wide` 42rem for two columns, `lg` 56rem for picker
   * grids or `xl` 64rem (three deck cards in a row).
   */
  size?: 'md' | 'wide' | 'lg' | 'xl';
  /**
   * `false` for a required decision: no close button, Escape and backdrop clicks do nothing
   * (`onClose` is never called; the owner closes it by setting `open` to false). Default `true`.
   */
  dismissible?: boolean;
  /**
   * Scope the dialog to this element instead of the viewport (the game board): it renders as an
   * absolute overlay inside the element (which must be positioned), dims and blocks only that box
   * and makes the element's other children `inert`; everything outside stays usable. `null`
   * while the element is not mounted yet (nothing renders). Omit for app dialogs.
   */
  container?: HTMLElement | null;
  /** Fixed row under the scrolling content, inside the same panel (e.g. an action bar). */
  footer?: ReactNode;
  /**
   * Escape goes here first: return `true` when it was handled (e.g. a mode was left) and the
   * dialog stays open; `false` lets it close as usual.
   */
  onEscape?: () => boolean;
  children: ReactNode;
}

const MAX_WIDTH = {
  md: 'max-w-md',
  wide: 'max-w-2xl',
  lg: 'max-w-4xl',
  xl: 'max-w-5xl',
} as const;

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Overlays open in a container; its other children are inert while at least one is open. */
const openOverlays = new WeakMap<HTMLElement, number>();

/**
 * Modal dialog. Viewport scope (default): the native `<dialog>` (`showModal`: top layer, focus
 * trap, Escape, inert page). Container scope (`container`): an `aria-modal` overlay inside that
 * element — backdrop, pointer blocking, `inert` and the focus trap end at its box (in-game
 * dialogs: header and card-details column stay usable). The backdrop only dims (`bg-black/50`,
 * no blur), so the panel is the single glass layer. Top row: optional `header` left, close button
 * right; the content below scrolls inside the panel. `bare`: the child alone, as the surface.
 */
export function GlassDialog({
  open,
  onClose,
  labelledBy,
  label,
  bare = false,
  tone = 'blue',
  className,
  header,
  size = 'md',
  dismissible = true,
  container,
  footer,
  onEscape,
  children,
}: GlassDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const scoped = container !== undefined;

  // Viewport scope: drive the native dialog.
  useEffect(() => {
    const dialog = ref.current;
    if (scoped || !dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open, scoped]);

  // Container scope: inert siblings, initial focus, focus return.
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!scoped || !open || !container || !overlay) return;
    const previous = document.activeElement as HTMLElement | null;
    const count = (openOverlays.get(container) ?? 0) + 1;
    openOverlays.set(container, count);
    for (const child of container.children) {
      if (child instanceof HTMLElement && !child.hasAttribute('data-dialog-overlay')) {
        child.inert = true;
      }
    }
    overlay.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
    return () => {
      const left = (openOverlays.get(container) ?? 1) - 1;
      openOverlays.set(container, left);
      if (left === 0) {
        for (const child of container.children) {
          if (child instanceof HTMLElement && !child.hasAttribute('data-dialog-overlay')) {
            child.inert = false;
          }
        }
      }
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [scoped, open, container]);

  const panel = bare ? (
    children
  ) : (
    <GlassPanel glare={false} tone={tone} className={cn('rounded-2xl', className)}>
      {/*
        The height cap must be definite for the content to scroll: the panel's own wrappers only
        have auto heights, so a percentage cap never resolves and the content would overflow and be
        clipped instead of scrolling. Viewport scope: 90dvh; container scope: the overlay's size
        (`100cqh`, the overlay is a size container) minus the panel border.
      */}
      <div
        className={cn(
          'flex flex-col',
          scoped ? 'max-h-[calc(100cqh-2px)]' : 'max-h-[calc(90dvh-2px)]',
        )}
      >
        {/* Close first in the DOM so it gets the initial focus; reversed row puts it on the right. */}
        <div className="flex h-12 shrink-0 flex-row-reverse items-center justify-between gap-2 pr-2 pl-1">
          {dismissible && (
            <GlassButton
              blur={false}
              size="icon"
              aria-label="Close"
              className="size-9 shrink-0"
              onClick={onClose}
            >
              <FontAwesomeIcon icon={faXmark} />
            </GlassButton>
          )}
          {/* `mr-auto`: stays left also without the close button (non-dismissible). */}
          <div className="mr-auto min-w-0">{header}</div>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-3">{children}</div>
        {footer && <div className="shrink-0 border-t border-white/15 px-3 py-2">{footer}</div>}
      </div>
    </GlassPanel>
  );

  if (scoped) {
    if (!open || !container) return null;
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (onEscape?.()) return;
        if (dismissible) onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      // Focus trap inside the overlay.
      const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    return createPortal(
      <div
        ref={overlayRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={label}
        data-dialog-overlay=""
        data-testid="board-dialog-backdrop"
        onKeyDown={onKeyDown}
        // A press on the overlay itself (not the panel) is a press on the backdrop.
        onPointerDown={(event) => dismissible && event.target === event.currentTarget && onClose()}
        // Size container: content can cap itself to the box (`--dialog-content-max`, e.g. card details).
        className="absolute inset-0 z-50 flex items-center justify-center overflow-hidden bg-black/50 p-2 text-inherit [container-type:size] [--dialog-content-max:calc(100cqh-5.25rem)]"
      >
        <div className={cn('flex max-h-full w-[calc(100%-1rem)] flex-col', MAX_WIDTH[size])}>
          {panel}
        </div>
      </div>,
      container,
    );
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      aria-label={label}
      // The native `close` event is queued: after a quick close → reopen it arrives while the dialog
      // is open again and must not close the new one.
      onClose={(event) => {
        const dialog = event.currentTarget;
        if (dialog.open) return;
        // A required decision: the browser may still force-close (repeated Escape); reopen it.
        if (!dismissible) {
          if (open) dialog.showModal();
          return;
        }
        onClose();
      }}
      onCancel={(event) => {
        if (!dismissible || onEscape?.()) event.preventDefault();
      }}
      // A click on the dialog element itself (not its content) is a click on the backdrop.
      onClick={(event) => dismissible && event.target === event.currentTarget && onClose()}
      className={cn(
        'm-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-visible bg-transparent p-0 text-inherit backdrop:bg-black/50',
        MAX_WIDTH[size],
      )}
    >
      {panel}
    </dialog>
  );
}
