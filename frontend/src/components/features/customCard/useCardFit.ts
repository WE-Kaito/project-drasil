import { useLayoutEffect, useRef } from 'react';
import { CANVAS_H } from './cardFrames';
import {
  FIT_STEPS,
  MAIN_EFFECT_MAX_LINES,
  countLines,
  firstFit,
  type TextField,
} from './customCardModel';

/*
 * Effect text fitting of the rendered card (ADR-092), measured in the DOM (chips make character
 * counts unreliable). The renderer marks its fitted texts with data attributes; `fitCard` steps
 * each through `FIT_STEPS` (`data-density`) and, for the main effect, sets the upward shift
 * (`--fit-shift`). Everything is written straight to the elements, never into React state, and the
 * result is a pure function of the layout: re-running it gives the same step and shift (no
 * flicker, no render loop). The page preview and the off-screen export render fit the same way.
 *
 * Markers:
 * - `data-fit-box="<field>"` (+ a `data-fit-content` child): the content must end inside the box.
 * - `data-fit-main="<field>"` (+ `data-fit-content`, optional `data-fit-stack`, `data-fit-limit`
 *   in canvas units): at most `MAIN_EFFECT_MAX_LINES` rendered lines; its last line ends above the
 *   limit (or above the `data-fit-footer` content), shifting the block (and the stack above it)
 *   upwards; the stack's top must stay below `MAIN_MIN_TOP`.
 */

/** Highest the main effect block (with the special lines above it) may reach: below the cost circle. */
const MAIN_MIN_TOP = 600;
/** Gap between the main effect's last line and the rule / DigiXros footer (design px). */
const FOOTER_GAP = 3;

/** Vertical centres (client px) of every text fragment under `root`, one per rendered line part. */
function textCentres(root: HTMLElement): number[] {
  const centres: number[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects())
      if (rect.height > 0) centres.push(rect.top + rect.height / 2);
  }
  return centres;
}

/** Fits `card`'s effect texts; returns the fields that do not fit even at the smallest step. */
export function fitCard(card: HTMLElement): TextField[] {
  const overflow: TextField[] = [];
  const bottomOf = (el: Element) => el.getBoundingClientRect().bottom;

  for (const box of card.querySelectorAll<HTMLElement>('[data-fit-box]')) {
    const content = box.querySelector<HTMLElement>('[data-fit-content]');
    if (!content) continue;
    const { step, ok } = firstFit(FIT_STEPS, (step) => {
      box.dataset.density = step;
      return bottomOf(content) <= bottomOf(box) + 0.5;
    });
    box.dataset.density = step;
    if (!ok) overflow.push(box.dataset.fitBox as TextField);
  }

  const main = card.querySelector<HTMLElement>('[data-fit-main]');
  if (main) {
    const content = main.querySelector<HTMLElement>('[data-fit-content]');
    const stack = main.querySelector<HTMLElement>('[data-fit-stack]');
    const footer = card.querySelector<HTMLElement>('[data-fit-footer]');
    const limitY = Number(main.dataset.fitLimit);
    let shift = 0;
    const measure = (step: string) => {
      main.dataset.density = step;
      main.style.setProperty('--fit-shift', '0px');
      const cardRect = card.getBoundingClientRect();
      // Client px per design px (the preview scales the card) and per canvas unit.
      const scale = cardRect.height / card.offsetHeight;
      const unit = cardRect.height / CANVAS_H;
      const footerTop = footer
        ? Math.min(...[...footer.children].map((child) => child.getBoundingClientRect().top))
        : Number.POSITIVE_INFINITY;
      const limit = Math.min(cardRect.top + limitY * unit, footerTop - FOOTER_GAP * scale);
      const contentRect = content?.getBoundingClientRect();
      const stackTop =
        stack && stack.childElementCount > 0 ? stack.getBoundingClientRect().top : Infinity;
      const top = Math.min(contentRect?.top ?? Infinity, stackTop);
      const lift = contentRect ? Math.max(0, contentRect.bottom - limit) : 0;
      shift = lift / scale;
      const lineHeight = content ? Number.parseFloat(getComputedStyle(content).lineHeight) : 0;
      const lines = content ? countLines(textCentres(content), lineHeight * scale) : 0;
      return (
        lines <= MAIN_EFFECT_MAX_LINES &&
        (top === Infinity || top - lift >= cardRect.top + MAIN_MIN_TOP * unit)
      );
    };
    const { step, ok } = firstFit(FIT_STEPS, measure);
    measure(step);
    main.style.setProperty('--fit-shift', `${shift}px`);
    if (!ok) overflow.push(main.dataset.fitMain as TextField);
  }
  return overflow;
}

/**
 * Fits the card under the returned ref after every commit and whenever a web font finishes
 * loading (a font swap re-wraps the text); `onFit` hears the overflowing fields when they change.
 */
export function useCardFit(onFit?: (overflow: readonly TextField[]) => void) {
  const ref = useRef<HTMLElement>(null);
  const reported = useRef<string | null>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const run = () => {
      const overflow = fitCard(card);
      const key = overflow.join(',');
      if (key === reported.current) return;
      reported.current = key;
      onFit?.(overflow);
    };
    run();
    document.fonts.addEventListener('loadingdone', run);
    return () => document.fonts.removeEventListener('loadingdone', run);
  });
  return ref;
}
