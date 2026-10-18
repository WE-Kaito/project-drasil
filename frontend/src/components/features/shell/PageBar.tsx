import { faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';

export interface PageBarProps {
  /** Page title, rendered as the page's `h1`. */
  title?: string;
  /** Back target; first-level pages go home. */
  to?: string;
  /** Page-specific controls, right-aligned. */
  children?: ReactNode;
}

/**
 * Sticky page bar below the app header: back button, page title, page actions. At the top it is a
 * floating glass pill in the content column; once the page scrolls (the header is then off-screen)
 * it morphs into a full-bleed bar with the header's look, and back on return. "Scrolled" comes
 * from an IntersectionObserver on a zero-height sentinel above the bar (one boolean, no scroll
 * listener); the morph itself is CSS transitions keyed on `data-scrolled`. ADR-021 notes this
 * sticky bar as the one accepted glass overlap.
 */
export function PageBar({ title, to = '/', children }: PageBarProps) {
  const navigate = useNavigate();
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry!.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const morph = 'duration-300 ease-out motion-reduce:transition-none';
  return (
    <>
      {/* 1px tall, pulled back by -1px margin: adds no height. */}
      <div ref={sentinel} aria-hidden className="-mb-px h-px" />
      <nav
        aria-label="Page"
        data-scrolled={scrolled}
        className={`group sticky top-0 z-20 px-4 transition-[padding] data-[scrolled=true]:px-0 ${morph}`}
      >
        <GlassPanel
          glare={false}
          className={[
            'mx-auto mt-3 h-11 max-w-[46rem] rounded-full',
            `transition-[max-width,border-radius,margin] ${morph}`,
            // full-bleed: the header's look (bottom border only, same drop shadow)
            'group-data-[scrolled=true]:mt-0 group-data-[scrolled=true]:max-w-full group-data-[scrolled=true]:rounded-none',
            'group-data-[scrolled=true]:border-0 group-data-[scrolled=true]:border-b group-data-[scrolled=true]:border-[color:var(--glass-border)] group-data-[scrolled=true]:dark:border-[color:var(--glass-border)]',
            'group-data-[scrolled=true]:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] group-data-[scrolled=true]:dark:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)]',
          ].join(' ')}
        >
          <div
            className={`mx-auto flex h-full w-full max-w-screen-md items-center gap-3 px-3 transition-[padding] group-data-[scrolled=true]:px-4 ${morph}`}
          >
            <GlassButton
              blur={false}
              size="icon"
              aria-label="Back"
              className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9"
              onClick={() => void navigate(to)}
            >
              <FontAwesomeIcon icon={faArrowLeft} />
            </GlassButton>
            {title && <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>}
            {children && <div className="ml-auto flex shrink-0 items-center gap-2">{children}</div>}
          </div>
        </GlassPanel>
      </nav>
    </>
  );
}
