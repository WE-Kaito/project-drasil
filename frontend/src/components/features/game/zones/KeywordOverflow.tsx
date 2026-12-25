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
import { useState, type SyntheticEvent } from 'react';
import { GlassPanel } from '../../../atoms/GlassPanel';

/**
 * The button lives inside a draggable board card and its popover is portalled, but React bubbles
 * synthetic events through the component tree either way: without this, a press on either would
 * start a dnd-kit drag (pointer / touch activators on the card), arm the board's long-press
 * context menu, open the right-click menu or count as a card click (select / double-click
 * suspend). Floating UI's own handlers sit on the same elements, so they still run. Key events
 * pass (no keyboard drag sensor; Escape must reach Floating UI's document listener).
 */
const stop = (event: SyntheticEvent) => event.stopPropagation();
const stopMenu = (event: SyntheticEvent) => {
  event.stopPropagation();
  event.preventDefault();
};
const isolate = {
  onPointerDown: stop,
  onMouseDown: stop,
  onTouchStart: stop,
  onClick: stop,
  onDoubleClick: stop,
  onContextMenu: stopMenu,
};

/** One orange keyword tag (the badge look, `keyword-tag` in index.css). */
export function KeywordTag({
  keyword,
  testId,
  'aria-hidden': ariaHidden,
}: {
  keyword: string;
  testId?: string;
  'aria-hidden'?: boolean;
}) {
  return (
    <span
      aria-hidden={ariaHidden}
      data-testid={testId}
      className="keyword-tag bg-[rgba(110,48,5,0.9)] text-[10px] leading-none text-[ghostwhite]"
    >
      {keyword}
    </span>
  );
}

/**
 * "+X" after the shown keyword tags of a top card (human 2026-11-15, divergence #134): the tag
 * shape 1.5× as tall, bright orange; a click opens a glass popover above it (portalled, so no card
 * or cell clips it) listing the X keywords not shown on the card. Escape /
 * outside press closes it. Open state stays local; the card never re-renders for it.
 * `all`: no tag is shown on the card (small cards from 3 keywords on, human 2026-12-25), so the
 * button shows the total without the plus and the popover lists every keyword.
 */
export function KeywordOverflow({ keywords, all = false }: { keywords: string[]; all?: boolean }) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'top',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    // Capture phase: the overflow button of another card stops its press from bubbling, which
    // must still count as an outside press here.
    useDismiss(context, { capture: { outsidePress: true } }),
    useRole(context, { role: 'dialog' }),
  ]);
  return (
    <>
      {/* The clip-path also clips hit testing, so the button is an unclipped box with 4 px of
          extra hit area around the visible tag (touch); the margins cancel it in the layout. */}
      <button
        ref={refs.setReference}
        type="button"
        data-testid="keyword-overflow"
        data-open={open}
        aria-label={
          all ? `Show all ${keywords.length} keywords` : `Show ${keywords.length} more keywords`
        }
        className="pointer-events-auto -m-1 cursor-pointer touch-manipulation p-1 outline-none [--kw-scale:1.25] focus-visible:[&>span]:brightness-125"
        {...getReferenceProps(isolate)}
      >
        {/* 12 px × 1.6em × 1.25 = 24 px: 1.5× the 16 px tags (10 px × 1.6em). */}
        <span className="keyword-tag bg-[#ff8c1a] text-[12px] leading-none font-bold text-[#1d0b00] shadow-[inset_0_0_4px_rgba(255,230,180,0.8)]">
          {all ? '' : '+'}
          {keywords.length}
        </span>
      </button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={refs.setFloating}
              style={floatingStyles}
              aria-label={all ? 'Keywords' : 'More keywords'}
              data-testid="keyword-popover"
              className="z-[60] flex max-w-[min(18rem,calc(100vw-1rem))] outline-none"
              {...getFloatingProps(isolate)}
            >
              <GlassPanel glare={false} className="w-full rounded-xl p-2">
                <div className="flex flex-wrap gap-1">
                  {keywords.map((k) => (
                    <KeywordTag key={k} keyword={k} testId="popover-keyword" />
                  ))}
                </div>
              </GlassPanel>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
