import { GlassButton } from '../atoms/GlassButton';
import { GlassPanel } from '../atoms/GlassPanel';
import { cn } from '@/lib/utils';

export interface UpdateToastProps {
  /** Visible text, also announced (`role="status"`). */
  message: string;
  actionLabel: string;
  onAction: () => void;
  dismissLabel: string;
  onDismiss: () => void;
  className?: string;
}

/**
 * Small bottom-centred notice with one action and a dismiss button. Dark glass without backdrop
 * blur: it floats over the header and the content panes (one glass layer per pixel).
 */
export function UpdateToast({
  message,
  actionLabel,
  onAction,
  dismissLabel,
  onDismiss,
  className,
}: UpdateToastProps) {
  return (
    <div
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex justify-center px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]',
        className,
      )}
    >
      <GlassPanel
        blur={false}
        tone="dark"
        role="status"
        className="pointer-events-auto w-auto max-w-full rounded-2xl text-sm text-neutral-100"
      >
        {/* The panel wraps its children in a full-width column; the row lives in here. */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-2 pr-2 pl-4">
          <span>{message}</span>
          <div className="flex gap-2">
            <GlassButton size="sm" blur={false} onClick={onAction}>
              {actionLabel}
            </GlassButton>
            <GlassButton size="sm" blur={false} variant="outline" onClick={onDismiss}>
              {dismissLabel}
            </GlassButton>
          </div>
        </div>
      </GlassPanel>
    </div>
  );
}
