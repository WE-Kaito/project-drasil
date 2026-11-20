/**
 * Shared classes of the footer icon tiles (`ManualTile`, `ContributeTile`, `DonateTile`; human
 * 2026-11-12 / 2026-11-15). Desktop: tinted tile, icon, flat coloured pill. Below sm the pill
 * becomes the whole tile: transparent, filling the tile, only the coloured icon centred, with
 * hover / press feedback and an inset focus ring on the tile area (no extra glass layer).
 */
export const TILE_PANEL = 'w-auto shrink-0 rounded-md max-sm:flex-1';

/** The tile body; pass the tint gradient alongside. */
export const TILE_BODY = 'flex h-full items-center gap-3 px-3 py-2 max-sm:p-0';

/** The icon beside the pill (desktop only); wrapper span, FA's own CSS beats `hidden` on the svg. */
export const TILE_ICON = 'flex shrink-0 text-xl max-sm:hidden';

/** The pill; pass its fill, hover fill and focus-ring colour alongside. */
export const TILE_PILL =
  'flex shrink-0 cursor-pointer items-center rounded-md px-3 py-1.5 text-sm font-semibold text-white outline-none focus-visible:ring-2 max-sm:min-h-11 max-sm:flex-1 max-sm:self-stretch max-sm:justify-center max-sm:bg-transparent max-sm:text-xl max-sm:hover:bg-white/10 max-sm:active:bg-white/20 max-sm:focus-visible:ring-inset';

/** Inside the pill: the label (desktop) and the icon (phones). */
export const PILL_LABEL = 'max-sm:hidden';
export const PILL_ICON = 'flex sm:hidden';
