import { cn } from '@/lib/utils';
import { MagicLoader, type MagicLoaderProps } from '../atoms/MagicLoader';

export interface LoadingViewProps {
  /** Visible text under the spinner, also announced (`role="status"`). */
  label?: string;
  size?: MagicLoaderProps['size'];
  /**
   * `true` (default): `flex-1 grid place-items-center`, i.e. fills the remaining height of a
   * flex-column parent and centres both ways; the page's `main` must be `flex flex-1 flex-col`
   * inside the shell. `false`: an inline centred block (no `flex-1`) for panels and dialogs.
   */
  fill?: boolean;
  className?: string;
}

/**
 * Spinner + optional label in place of content that is still loading. No panel of its own.
 *
 * @example
 * {query.isPending ? <LoadingView label="Loading cards…" /> : <Content />}
 * <LoadingView size="sm" fill={false} label="Saving…" />
 */
export function LoadingView({ label, size = 'md', fill = true, className }: LoadingViewProps) {
  return (
    <div
      role="status"
      aria-label={label ? undefined : 'Loading'}
      className={cn(fill ? 'grid flex-1 place-items-center' : 'py-4', className)}
    >
      <div className="flex flex-col items-center gap-4">
        <MagicLoader size={size} />
        {label && <span className="loose-label text-base text-neutral-200">{label}</span>}
      </div>
    </div>
  );
}
