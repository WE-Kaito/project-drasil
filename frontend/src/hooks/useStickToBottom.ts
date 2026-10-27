import { useLayoutEffect, useRef, type RefObject } from 'react';

/** How close to the end still counts as "at the bottom", px. */
const SLACK = 24;

/**
 * Chat-style scrolling for a list whose newest item is at the bottom: when `count` grows the
 * scroller jumps to the end, unless the reader had scrolled up (then it stays where it is until
 * they scroll back down). Returns the `onScroll` handler for the scroller.
 */
export function useStickToBottom(ref: RefObject<HTMLElement | null>, count: number) {
  const stick = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [ref, count]);
  return () => {
    const el = ref.current;
    if (el) stick.current = el.scrollTop + el.clientHeight >= el.scrollHeight - SLACK;
  };
}
