import {
  DECK_FORMAT_LABEL,
  FORMAT_BLOCK_TEXT,
  formatBlockReason,
  type DeckFormat,
} from '@drasil/shared';
import highlanderSvg from '../../../assets/formats/highlander.svg?raw';
import pauperSvg from '../../../assets/formats/pauper.svg?raw';
import standardSvg from '../../../assets/formats/standard.svg?raw';
import unlimitedSvg from '../../../assets/formats/unlimited.svg?raw';
import { cn } from '@/lib/utils';
import { InlineSvg } from '../../atoms/InlineSvg';

const SVG: Record<DeckFormat, string> = {
  standard: standardSvg,
  unlimited: unlimitedSvg,
  highlander: highlanderSvg,
  pauper: pauperSvg,
};

/** "Standard: allowed" / "Pauper: not allowed (rare cards)". */
export function formatStatusLabel(
  format: DeckFormat,
  deck: { main: readonly string[]; egg: readonly string[] },
  allowed: readonly DeckFormat[],
): string {
  if (allowed.includes(format)) return `${DECK_FORMAT_LABEL[format]}: allowed`;
  const reason = formatBlockReason(format, deck, allowed);
  return `${DECK_FORMAT_LABEL[format]}: not allowed${reason ? ` (${FORMAT_BLOCK_TEXT[reason]})` : ''}`;
}

/**
 * Deck tile order (human 2026-11-11, replaces the 2026-11-09 zig-zag): a compact 2×2 grid, top row
 * Standard | Unlimited, bottom row Highlander | Pauper.
 */
const GRID: readonly DeckFormat[] = ['standard', 'unlimited', 'highlander', 'pauper'];

/** The deck window title bar's inline row keeps its order (human 2026-11-09). */
const ROW: readonly DeckFormat[] = ['standard', 'highlander', 'pauper', 'unlimited'];

const ICON =
  'drop-shadow-[0_0_2px_rgba(0,0,0,0.9)] data-[allowed=false]:text-[coral] data-[allowed=true]:text-[aquamarine]';

/**
 * The deck's format icons (ADR-080), all the same size, aquamarine when `allowed` holds the format,
 * coral when not; label and native tooltip say why not (`formatBlockReason`, no card data needed).
 * `grid` (deck tiles): a compact 2×2 grid (see `GRID`) of 12 px icons. `row` (deck window title
 * bar, 36 px high): one inline row of 14 px icons (see `ROW`). `copy` drops the test id (the
 * title bar's marquee repeat).
 */
export function DeckFormatIcons({
  main,
  egg,
  allowed,
  layout = 'grid',
  copy = false,
  className,
}: {
  main: readonly string[];
  egg: readonly string[];
  allowed: readonly DeckFormat[];
  layout?: 'grid' | 'row';
  copy?: boolean;
  className?: string;
}) {
  const row = layout === 'row';
  return (
    <ul
      aria-label="Formats"
      data-testid={copy ? undefined : 'deck-formats'}
      data-layout={layout}
      className={cn(
        row
          ? 'flex shrink-0 items-center gap-[3px]'
          : 'grid shrink-0 grid-cols-[12px_12px] grid-rows-[12px_12px] gap-[2px]',
        className,
      )}
    >
      {(row ? ROW : GRID).map((format) => {
        const label = formatStatusLabel(format, { main, egg }, allowed);
        return (
          <li key={format} className="flex">
            <InlineSvg
              svg={SVG[format]}
              role="img"
              aria-label={label}
              title={label}
              data-format={format}
              data-allowed={allowed.includes(format)}
              className={cn(row ? 'size-[14px]' : 'size-[12px]', ICON)}
            />
          </li>
        );
      })}
    </ul>
  );
}
