import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';
import { GlassButton } from '../atoms/GlassButton';

/** Page numbers to show: first, last, and the current one with one neighbour each side; gaps as `null`. */
export function pageWindow(page: number, pages: number): (number | null)[] {
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  const out: (number | null)[] = [];
  for (let p = 1; p <= pages; p++) {
    if (keep.has(p)) out.push(p);
    else if (out.at(-1) !== null) out.push(null);
  }
  return out;
}

export interface PaginationProps {
  /** 1-based. */
  page: number;
  pages: number;
  onChange: (page: number) => void;
  /** Accessible name of the navigation. */
  label?: string;
  className?: string;
}

/**
 * Page navigation: previous / next and the page numbers around the current one (`pageWindow`),
 * the current page marked `aria-current="page"`. Dumb: value in, `onChange` out.
 */
export function Pagination({
  page,
  pages,
  onChange,
  label = 'Pagination',
  className,
}: PaginationProps) {
  const button = 'size-9 min-w-9 px-0 text-sm max-sm:min-h-9 max-sm:min-w-9';
  return (
    <nav aria-label={label} className={cn('flex items-center justify-center gap-1.5', className)}>
      <GlassButton
        size="icon"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        className={cn(button, 'disabled:opacity-40')}
      >
        <FontAwesomeIcon icon={faChevronLeft} className="text-xs" />
      </GlassButton>
      {pageWindow(page, pages).map((p, i) =>
        p === null ? (
          <span
            key={`gap-${i}`}
            aria-hidden
            className="loose-label px-1 text-neutral-400 nature:text-neutral-100"
          >
            …
          </span>
        ) : (
          <GlassButton
            key={p}
            size="icon"
            aria-label={`Page ${p}`}
            aria-current={p === page ? 'page' : undefined}
            onClick={() => p !== page && onChange(p)}
            className={cn(
              button,
              'font-cousine',
              p === page &&
                'text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)] ring-1 ring-sky-300/60',
            )}
          >
            {p}
          </GlassButton>
        ),
      )}
      <GlassButton
        size="icon"
        aria-label="Next page"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
        className={cn(button, 'disabled:opacity-40')}
      >
        <FontAwesomeIcon icon={faChevronRight} className="text-xs" />
      </GlassButton>
    </nav>
  );
}
