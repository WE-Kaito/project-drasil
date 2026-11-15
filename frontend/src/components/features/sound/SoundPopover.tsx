import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { GlassPanel } from '../../atoms/GlassPanel';

/** A dropdown list portalled out of the popover (the playlist select) is not an outside press. */
const outsidePress = (event: MouseEvent) =>
  !(event.target instanceof Element && event.target.closest('[role="listbox"]'));

/**
 * Gap below the button: at least 8 px, and always enough that the popover starts 4 px below the
 * bottom edge of the glass bar the button sits in (app header / pinned page bar). The button sits
 * ~10 px above that edge, so a flat 8 px gap let the popover's glass overlap the bar's bottom row:
 * two backdrop-filter layers over the same pixels, and Chromium re-composited the bar's blur
 * strip above the popover on every slider tick (a ~10 px band flickering across the header while
 * dragging, human 2026-11-14).
 */
const clearBar: Parameters<typeof offset>[0] = ({ elements, placement }) => {
  // Floating UI hands the position reference in as a virtual element; the DOM node is its
  // `contextElement`.
  const reference = elements.reference;
  const node = reference instanceof Element ? reference : reference.contextElement;
  const bar = node?.closest('header, nav');
  if (!bar || !placement.startsWith('bottom')) return 8;
  const gap = bar.getBoundingClientRect().bottom - reference.getBoundingClientRect().bottom;
  return Math.max(8, Math.ceil(gap) + 4);
};

/**
 * Open state + Floating UI wiring for the header sound buttons (SFX volume, radio): a click
 * toggles, Escape / outside press closes, placed below-right of the button and shifted into the
 * viewport (8 px padding; compact phones included).
 */
export function useSoundPopover() {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-end',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [offset(clearBar), flip({ padding: 8 }), shift({ padding: 8 })],
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context, { outsidePress }),
    useRole(context, { role: 'dialog' }),
  ]);
  return { open, setOpen, refs, floatingStyles, context, getReferenceProps, getFloatingProps };
}

export type SoundPopoverState = ReturnType<typeof useSoundPopover>;

/**
 * The popover: one glass panel (the only glass layer over the page there; everything inside sits
 * on it without blur of its own), portalled, focus kept inside while open.
 */
export function SoundPopover({
  popover,
  label,
  testId,
  className,
  children,
}: {
  popover: SoundPopoverState;
  label: string;
  testId: string;
  className?: string;
  children: ReactNode;
}) {
  if (!popover.open) return null;
  return (
    <FloatingPortal>
      <FloatingFocusManager context={popover.context} modal={false} initialFocus={-1}>
        <div
          ref={popover.refs.setFloating}
          style={popover.floatingStyles}
          aria-label={label}
          data-testid={testId}
          className={cn('z-[60] flex max-w-[calc(100vw-1rem)] outline-none', className)}
          {...popover.getFloatingProps()}
        >
          <GlassPanel
            glare={false}
            className="w-full rounded-xl bg-[color:var(--glass-tint-popover)] px-3 py-2.5 text-[ghostwhite]"
          >
            {children}
          </GlassPanel>
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
}
