import {
  FloatingArrow,
  FloatingPortal,
  arrow,
  autoUpdate,
  flip,
  offset,
  safePolygon,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '../../state/useMediaQuery';

export interface TooltipProps {
  /** Tooltip content; may contain links (the pointer can move into the bubble). */
  content: ReactNode;
  /** The trigger content; wrapped in a focusable inline span. */
  children: ReactNode;
  /** Bubble classes (background, text). */
  className?: string;
  /** Arrow fill; must match the bubble background. */
  arrowColor: string;
  /** Trigger span classes. */
  triggerClassName?: string;
}

/**
 * Tooltip on Floating UI (ADR-031): opens on hover and focus (80ms delay), on touch screens on tap;
 * closes on leave, blur, Escape or an outside tap. Rendered through a portal at `document.body`
 * (inside the enclosing modal `<dialog>`, if any) above the trigger (`flip`/`shift` keep it on screen), with an arrow; `role="tooltip"` and
 * `aria-describedby` on the trigger.
 */
export function Tooltip({
  content,
  children,
  className,
  arrowColor,
  triggerClassName,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const arrowRef = useRef<SVGSVGElement>(null);
  const touch = useMediaQuery('(hover: none)');
  const { refs, floatingStyles, context, elements } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'top',
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), flip(), shift({ padding: 8 }), arrow({ element: arrowRef })],
  });
  // Inside a modal <dialog> (top layer, rest of the page inert) the bubble must live in the dialog.
  const portalRoot = elements.domReference?.closest('dialog') ?? undefined;
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, {
      enabled: !touch,
      delay: { open: 80, close: 80 },
      handleClose: safePolygon(),
    }),
    useFocus(context, { enabled: !touch }),
    useClick(context, { enabled: touch }),
    useDismiss(context),
    useRole(context, { role: 'tooltip' }),
  ]);

  return (
    <>
      <span
        ref={refs.setReference}
        tabIndex={0}
        className={cn(
          'outline-none focus-visible:ring-2 focus-visible:ring-white/60',
          triggerClassName,
        )}
        {...getReferenceProps()}
      >
        {children}
      </span>
      {open && (
        <FloatingPortal root={portalRoot}>
          <div
            ref={refs.setFloating}
            style={floatingStyles}
            className={cn(
              'z-50 max-w-[300px] rounded-[4px] px-2 py-1 shadow-[0_2px_8px_rgba(0,0,0,0.5)]',
              className,
            )}
            {...getFloatingProps()}
          >
            {content}
            <FloatingArrow ref={arrowRef} context={context} fill={arrowColor} />
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
