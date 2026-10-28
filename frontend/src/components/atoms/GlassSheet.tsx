import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { GlassButton } from './GlassButton';

export interface GlassSheetProps {
  open: boolean;
  /** Escape, a tap on the backdrop, the close button. */
  onClose: () => void;
  /** Id of the element naming the sheet (inside `header`). */
  labelledBy: string;
  /** Left side of the top row; the close button stays right. */
  header?: ReactNode;
  className?: string;
  'data-testid'?: string;
  /** Fills the sheet below the top row (a flex column); children scroll themselves. */
  children: ReactNode;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Bottom sheet (phones, compact landscape): slides up from the screen's bottom edge (transform
 * only), rounded top corners and a grab-handle look, at most 70 % of the visible height. Modal:
 * dimmed backdrop (no blur, so the sheet is the one glass layer), focus moves in (an element with
 * `data-autofocus` first) and is trapped, Escape / backdrop / close button call `onClose`, focus
 * returns on close. Stays mounted while closed (`inert`, slid out) so it can animate both ways.
 * The on-screen keyboard: `visualViewport` lifts the sheet above it (`--kb`) and caps its height
 * to the visible part (`--vvh`). Dumb: no store hooks.
 */
export function GlassSheet({
  open,
  onClose,
  labelledBy,
  header,
  className,
  'data-testid': testId,
  children,
}: GlassSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!open || !sheet) return;
    const previous = document.activeElement as HTMLElement | null;
    const first =
      sheet.querySelector<HTMLElement>('[data-autofocus]') ??
      sheet.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus({ preventScroll: true });
    const vv = window.visualViewport;
    const fit = () => {
      const visible = vv ? vv.height : window.innerHeight;
      const keyboard = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      sheet.style.setProperty('--kb', `${Math.round(keyboard)}px`);
      sheet.style.setProperty('--vvh', `${Math.round(visible)}px`);
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    return () => {
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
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
      data-open={open}
      inert={!open}
      className="group pointer-events-none fixed inset-0 z-50 data-[open=true]:pointer-events-auto"
    >
      <div
        aria-hidden="true"
        data-testid={testId ? `${testId}-backdrop` : undefined}
        // A click, not a press: closing on pointerdown would let the same tap's click land on the
        // board beneath the closing sheet.
        onClick={onClose}
        className="absolute inset-0 bg-black/50 opacity-0 transition-opacity duration-300 group-data-[open=true]:opacity-100"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        data-testid={testId}
        onKeyDown={onKeyDown}
        className={cn(
          'absolute inset-x-0 bottom-(--kb,0px) mx-auto flex h-[min(70dvh,calc(var(--vvh,100dvh)-1rem))] w-full max-w-xl translate-y-[calc(100%+var(--kb,0px))] flex-col rounded-t-2xl border border-b-0 border-[color:var(--glass-border)] pb-[env(safe-area-inset-bottom)] text-neutral-100 transition-transform duration-300 ease-out group-data-[open=true]:translate-y-0 motion-reduce:transition-none',
          'bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)] backdrop-blur-[var(--glass-blur)] saturate-[var(--glass-saturate)]',
          'shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_-12px_30px_-12px_rgba(0,0,0,0.7)]',
          className,
        )}
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-white/40"
        />
        <div className="flex h-10 shrink-0 flex-row-reverse items-center justify-between gap-2 pr-2 pl-3">
          <GlassButton
            blur={false}
            size="icon"
            aria-label="Close"
            className="size-8 shrink-0"
            onClick={onClose}
          >
            <FontAwesomeIcon icon={faXmark} />
          </GlassButton>
          <div className="mr-auto min-w-0">{header}</div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
