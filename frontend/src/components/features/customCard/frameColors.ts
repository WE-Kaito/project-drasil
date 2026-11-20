/**
 * Tailwind classes that put a card's colours into CSS variables `--c1` … `--c4` (frame colour
 * tokens in tokens.css). Literal strings so Tailwind generates them; the preview's art placeholder
 * reads `--c1`.
 */
const SLOT_CLASSES: readonly Readonly<Record<string, string>>[] = [
  {
    Red: '[--c1:var(--dcg-red)]',
    Yellow: '[--c1:var(--dcg-yellow)]',
    Green: '[--c1:var(--dcg-green)]',
    Blue: '[--c1:var(--dcg-blue)]',
    Purple: '[--c1:var(--dcg-purple)]',
    Black: '[--c1:var(--dcg-black)]',
    White: '[--c1:var(--dcg-white)]',
  },
  {
    Red: '[--c2:var(--dcg-red)]',
    Yellow: '[--c2:var(--dcg-yellow)]',
    Green: '[--c2:var(--dcg-green)]',
    Blue: '[--c2:var(--dcg-blue)]',
    Purple: '[--c2:var(--dcg-purple)]',
    Black: '[--c2:var(--dcg-black)]',
    White: '[--c2:var(--dcg-white)]',
  },
  {
    Red: '[--c3:var(--dcg-red)]',
    Yellow: '[--c3:var(--dcg-yellow)]',
    Green: '[--c3:var(--dcg-green)]',
    Blue: '[--c3:var(--dcg-blue)]',
    Purple: '[--c3:var(--dcg-purple)]',
    Black: '[--c3:var(--dcg-black)]',
    White: '[--c3:var(--dcg-white)]',
  },
  {
    Red: '[--c4:var(--dcg-red)]',
    Yellow: '[--c4:var(--dcg-yellow)]',
    Green: '[--c4:var(--dcg-green)]',
    Blue: '[--c4:var(--dcg-blue)]',
    Purple: '[--c4:var(--dcg-purple)]',
    Black: '[--c4:var(--dcg-black)]',
    White: '[--c4:var(--dcg-white)]',
  },
];

/** Classes setting `--c1…` for these colours (unknown names fall back to white). */
export const colorVars = (colors: readonly string[]) =>
  colors.map((color, i) => SLOT_CLASSES[i]?.[color] ?? SLOT_CLASSES[i]?.White ?? '').join(' ');
