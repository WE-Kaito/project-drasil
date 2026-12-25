/** Old ColorSpan getCardColor: [background, text colour]; unknown colours are not listed. */
export const CARD_COLORS: Readonly<Record<string, readonly [string, string]>> = {
  Red: ['bg-[#b02626]', 'text-[ghostwhite]'],
  Yellow: ['bg-[#cbbc2f]', 'text-black'],
  Green: ['bg-[#0c8a3e]', 'text-[ghostwhite]'],
  Blue: ['bg-[#017fc2]', 'text-[ghostwhite]'],
  Purple: ['bg-[#7f2dbd]', 'text-[ghostwhite]'],
  Black: ['bg-[#212121]', 'text-[ghostwhite]'],
  White: ['bg-[#DBDBDB]', 'text-black'],
};

/** A card's known colours as one primitive for store selectors ("Red,Blue"); empty for none. */
export const colorKey = (colors: readonly string[]) =>
  colors.filter((c) => c in CARD_COLORS).join(',');

/**
 * Text colour over all colours of a `colorKey` at once, with a soft halo in the opposite tone:
 * black as soon as Yellow or White is among them (white text is at most 2:1 on those, black still
 * 3:1 on Red and Purple), except next to Black, where black text would vanish; else ghost-white.
 */
export function textOnColors(key: string): string {
  const colors = key.split(',');
  const light = colors.some((c) => CARD_COLORS[c]?.[1] === 'text-black');
  return light && !colors.includes('Black')
    ? 'text-black [text-shadow:0_0_2px_rgba(255,255,255,0.6)]'
    : 'text-[ghostwhite] [text-shadow:0_0_2px_#000,0_0_2px_#000]';
}
