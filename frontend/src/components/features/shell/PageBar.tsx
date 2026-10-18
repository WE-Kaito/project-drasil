import { faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';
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
 * Floating glass pill below the app header, inside the content column: back button, page title,
 * page actions. Not sticky and never overlapping the header, so both may blur.
 */
export function PageBar({ title, to = '/', children }: PageBarProps) {
  const navigate = useNavigate();
  return (
    <nav aria-label="Page" className="mx-auto mt-3 max-w-screen-md px-4">
      <GlassPanel glare={false} className="h-11 rounded-full">
        <div className="flex h-full items-center gap-3 px-3">
          <GlassButton
            blur={false}
            size="icon"
            aria-label="Back"
            className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9"
            onClick={() => void navigate(to)}
          >
            <FontAwesomeIcon icon={faArrowLeft} />
          </GlassButton>
          {title && <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h1>}
          {children && <div className="ml-auto flex shrink-0 items-center gap-2">{children}</div>}
        </div>
      </GlassPanel>
    </nav>
  );
}
