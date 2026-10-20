// EXPERIMENTAL: letter-by-letter "decode" of the page title from Digicode to the default font.
// Visual flourish only; may be tuned or removed without affecting behaviour.
import type { CSSProperties } from 'react';

const LETTER = /[A-Za-z]/;
/** Per-letter switch duration and the total budget (ms); must match `decode-letter` in decode.css. */
const SWITCH_MS = 120;
const TOTAL_MS = 1200;
const MAX_STAGGER_MS = 35;

const digicodeReady = () => {
  try {
    return document.fonts.check("16px 'Digicode'");
  } catch {
    return false;
  }
};

/**
 * Title text that "decodes" on mount: every letter starts as a Digicode glyph (it only has
 * A–Z/a–z; other characters are in the default font from the start) and flips in place to the
 * default font one after another (CSS animation, stagger 35ms, capped so any title finishes
 * within 1.2s; none with reduced motion). Remount (`key`) to replay.
 *
 * Each letter cell is the final League Spartan character, so width and start position never
 * change: during its delay that character is transparent and a Digicode glyph sits absolutely
 * centred over it at 0.66em. Digicode is monospaced (advance 0.88em, ink ~0.57em); at 0.66em its
 * ink fits the common League Spartan advances (narrowest common: "r", 0.38em), only i/l/I overhang
 * by about 1px and are clipped to their cell (`overflow-hidden` on the glyph box), so the glyphs
 * never add overflow. Renders a fragment for a `relative` parent (the `h1`): a visually-hidden full
 * text for assistive tech and the letter row itself, which also sizes the parent (a separate
 * sizing copy was a single kerned run and came out narrower than the per-letter spans, so the row
 * overflowed by a fraction of a pixel and showed an ellipsis). The row truncates with an ellipsis
 * only when the parent is genuinely narrower than the title. The stagger index is a per-letter CSS variable via `style`
 * (`attr()` inside `calc()` is not broadly supported). Skips the effect when Digicode is not
 * loaded yet.
 */
export function DecodedTitle({ text }: { text: string }) {
  const chars = [...text];
  const animate = digicodeReady();
  const stagger =
    chars.length > 1 ? Math.min(MAX_STAGGER_MS, (TOTAL_MS - SWITCH_MS) / (chars.length - 1)) : 0;
  return (
    <>
      <span className="sr-only">{text}</span>
      <span
        aria-hidden
        data-decoded-title
        style={{ '--stagger': `${stagger}ms` } as CSSProperties}
        className="block truncate whitespace-pre"
      >
        {chars.map((char, i) =>
          animate && LETTER.test(char) ? (
            <span key={i} style={{ '--i': i } as CSSProperties} className="relative">
              <span data-decode-final className="decode-final">
                {char}
              </span>
              <span
                data-decode-glyph
                className="decode-glyph absolute inset-0 flex items-center justify-center overflow-hidden font-['Digicode'] text-[0.66em] font-normal"
              >
                {char}
              </span>
            </span>
          ) : (
            <span key={i}>{char}</span>
          ),
        )}
      </span>
    </>
  );
}
