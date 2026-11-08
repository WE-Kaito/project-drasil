import { faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState, type ReactNode } from 'react';
import { GlassPanel, type GlassPanelProps } from '../atoms/GlassPanel';

export type GlassAccordionProps = Omit<GlassPanelProps, 'title' | 'children'> & {
  title: ReactNode;
  /** Initially expanded. Default `false`. */
  defaultOpen?: boolean;
  /** The header cannot be toggled and the content stays collapsed (dimmed). Default `false`. */
  disabled?: boolean;
  children: ReactNode;
};

/**
 * Glass panel with a full-width header button that expands/collapses its content. Height animates
 * with the CSS grid-rows trick (0fr ↔ 1fr), no JS measuring. Collapsed content is `invisible`
 * (after the transition) and `inert`, so it is neither focusable nor announced. Children mount on
 * the first open. `disabled` collapses it and dims the header; re-enabled, it returns to its
 * previous open state.
 */
export function GlassAccordion({
  title,
  defaultOpen = false,
  disabled = false,
  children,
  ...props
}: GlassAccordionProps) {
  const [open, setOpen] = useState(defaultOpen);
  // Children mount on the first open and stay mounted (keeps the close animation and state).
  // Until then a collapsed accordion costs nothing: lazy images still load while only hidden.
  const [mounted, setMounted] = useState(defaultOpen);
  const contentId = useId();
  const expanded = open && !disabled;

  return (
    <GlassPanel {...props}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={contentId}
        disabled={disabled}
        onClick={() => {
          setOpen(!open);
          setMounted(true);
        }}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-3xl px-5 py-3 text-left font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="min-w-0 truncate">{title}</span>
        <FontAwesomeIcon
          icon={faChevronDown}
          data-open={expanded}
          className="shrink-0 transition-transform duration-200 data-[open=true]:rotate-180 motion-reduce:transition-none"
        />
      </button>
      <div
        id={contentId}
        data-open={expanded}
        inert={!expanded}
        className="grid grid-rows-[0fr] transition-[grid-template-rows,visibility] duration-200 data-[open=false]:invisible data-[open=true]:grid-rows-[1fr] motion-reduce:transition-none"
      >
        <div className="min-h-0 overflow-hidden">{mounted && children}</div>
      </div>
    </GlassPanel>
  );
}
