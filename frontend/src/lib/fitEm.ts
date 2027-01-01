/**
 * Shrink-to-fit by measuring, outside React: an element's own width in its own em is written to a
 * CSS custom property (on the element or on `host(el)`), and a CSS rule turns that number into a
 * font size against the room there is (a size container's `cqw`). The number holds at every font
 * size as long as the element's paddings are em-sized, so the measurement does not chase its own
 * result. One observer per property: it measures an element when it is laid out and again when
 * its size changes (web font loaded, text shrunk). The tolerance keeps the pixel rounding of a
 * shrunk element from writing a new value each time; the value is written in the next frame, not
 * inside the observer's delivery (that would resize an observed element: "ResizeObserver loop").
 */
const STEP = 0.05;
const TOLERANCE = 0.15;

/** A ref callback (React 19: returns its cleanup) that keeps `property` on the element current. */
export function emWidthRef(
  property: `--${string}`,
  host: (el: HTMLElement) => HTMLElement | null = (el) => el,
) {
  const measure = (el: HTMLElement) => {
    const fontSize = Number.parseFloat(getComputedStyle(el).fontSize);
    const target = host(el);
    if (!el.offsetWidth || !fontSize || !target) return;
    const em = Math.ceil(el.offsetWidth / fontSize / STEP) * STEP;
    const known = Number.parseFloat(target.style.getPropertyValue(property));
    if (!(Math.abs(em - known) <= TOLERANCE)) target.style.setProperty(property, em.toFixed(2));
  };
  const sizes =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver((entries) => {
          const elements = entries.map((entry) => entry.target as HTMLElement);
          requestAnimationFrame(() => elements.forEach(measure));
        });
  return (el: HTMLElement) => {
    sizes?.observe(el);
    return () => sizes?.unobserve(el);
  };
}
