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
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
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
          <GlassPanel glare={false} className="w-full rounded-xl px-3 py-2.5 text-[ghostwhite]">
            {children}
          </GlassPanel>
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
}
