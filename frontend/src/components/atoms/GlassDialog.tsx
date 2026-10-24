import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, type ReactNode } from 'react';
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
  className?: string;
  /** Left side of the top row, on the same row as the close button (which stays right). */
  header?: ReactNode;
  /** Maximum width: `md` 28rem (default) or `lg` 56rem for picker grids. */
  size?: 'md' | 'lg';
  children: ReactNode;
}

/**
 * Modal on the native `<dialog>` (`showModal`: top layer, focus trap, Escape, inert page). The
 * backdrop only dims (`bg-black/50`, no blur), so the panel is the single glass layer over the
 * page. Top row: optional `header` left, close button right; the content below scrolls inside the
 * panel.
 */
export function GlassDialog({
  open,
  onClose,
  labelledBy,
  tone = 'blue',
  className,
  header,
  size = 'md',
  children,
}: GlassDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      // The native `close` event is queued: after a quick close → reopen it arrives while the dialog
      // is open again and must not close the new one.
      onClose={(event) => !event.currentTarget.open && onClose()}
      // A click on the dialog element itself (not its content) is a click on the backdrop.
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className={cn(
        'm-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-visible bg-transparent p-0 text-inherit backdrop:bg-black/50',
        size === 'lg' ? 'max-w-4xl' : 'max-w-md',
      )}
    >
      <GlassPanel glare={false} tone={tone} className={cn('rounded-2xl', className)}>
        <div className="flex max-h-[calc(90dvh-2px)] flex-col">
          {/* Close first in the DOM so `showModal` focuses it; reversed row puts it on the right. */}
          <div className="flex h-12 shrink-0 flex-row-reverse items-center justify-between gap-2 pr-2 pl-1">
            <GlassButton
              blur={false}
              size="icon"
              aria-label="Close"
              className="size-9 shrink-0"
              onClick={onClose}
            >
              <FontAwesomeIcon icon={faXmark} />
            </GlassButton>
            <div className="min-w-0">{header}</div>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-3">{children}</div>
        </div>
      </GlassPanel>
    </dialog>
  );
}
