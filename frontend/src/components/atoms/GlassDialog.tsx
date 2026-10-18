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
  children: ReactNode;
}

/**
 * Modal on the native `<dialog>` (`showModal`: top layer, focus trap, Escape, inert page). The
 * backdrop only dims (`bg-black/50`, no blur), so the panel is the single glass layer over the
 * page. Content scrolls inside the panel.
 */
export function GlassDialog({
  open,
  onClose,
  labelledBy,
  tone = 'blue',
  className,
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
      onClose={onClose}
      // A click on the dialog element itself (not its content) is a click on the backdrop.
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-visible bg-transparent p-0 text-inherit backdrop:bg-black/50"
    >
      <GlassPanel glare={false} tone={tone} className={cn('rounded-2xl', className)}>
        <div className="relative max-h-[calc(90dvh-2px)] overflow-y-auto overscroll-contain p-3 pt-12">
          <GlassButton
            blur={false}
            size="icon"
            aria-label="Close"
            className="absolute top-2 right-2 size-9"
            onClick={onClose}
          >
            <FontAwesomeIcon icon={faXmark} />
          </GlassButton>
          {children}
        </div>
      </GlassPanel>
    </dialog>
  );
}
