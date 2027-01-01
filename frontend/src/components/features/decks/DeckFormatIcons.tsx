import {
  DECK_FORMAT_LABEL,
  FORMAT_BLOCK_TEXT,
  deckHasCustomCards,
  formatBlockReason,
  isMainDeckComplete,
  lobbyFormatLabel,
  type DeckFormat,
} from '@drasil/shared';
import highlanderSvg from '../../../assets/formats/highlander.svg?raw';
import pauperSvg from '../../../assets/formats/pauper.svg?raw';
import standardSvg from '../../../assets/formats/standard.svg?raw';
import unlimitedSvg from '../../../assets/formats/unlimited.svg?raw';
import { cn } from '@/lib/utils';
import { CustomCardMark } from '../../atoms/CustomCardMark';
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

const SHADOW = 'drop-shadow-[0_0_2px_rgba(0,0,0,0.9)]';

const ICON = 'data-[allowed=false]:text-[coral] data-[allowed=true]:text-[aquamarine]';

/** What the wrench of a deck with custom cards says (ADR-096). */
const customDeckLabel = (deck: { main: readonly string[] }) =>
  `Contains custom cards: only playable in "${lobbyFormatLabel('custom')}" rooms${
    isMainDeckComplete(deck) ? '' : ` (${FORMAT_BLOCK_TEXT.incomplete})`
  }`;

/**
 * The deck's format icons (ADR-080), all the same size, aquamarine when `allowed` holds the format,
 * coral when not; label and native tooltip say why not (`formatBlockReason`, no card data needed).
 * `grid` (deck tiles): a compact 2×2 grid (see `GRID`) of 12 px icons. `row` (deck window title
 * bar, 36 px high): one inline row of 14 px icons (see `ROW`). `copy` drops the test id (the
 * title bar's marquee repeat).
 *
 * A deck with custom cards plays no format (human 2027-01-01, ADR-096): one wrench replaces the
 * four icons, yellow, or coral while the main deck is incomplete; 20 px centred in the grid's box,
 * 16 px in the row.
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
  if (deckHasCustomCards({ main, egg })) {
    const label = customDeckLabel({ main });
    return (
      // the tooltip sits on the HTML box: browsers show none for an svg's `title` attribute
      <span
        title={label}
        data-testid={copy ? undefined : 'deck-formats'}
        data-layout={layout}
        data-custom
        className={cn(
          'flex shrink-0 items-center justify-center',
          !row && 'size-[26px]',
          className,
        )}
      >
        <CustomCardMark
          label={label}
          testId={copy ? 'custom-deck-icon-copy' : 'custom-deck-icon'}
          className={cn(
            SHADOW,
            row ? 'text-[16px]' : 'text-[20px]',
            !isMainDeckComplete({ main }) && 'text-[color:coral]',
          )}
        />
      </span>
    );
  }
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
              className={cn(row ? 'size-[14px]' : 'size-[12px]', SHADOW, ICON)}
            />
          </li>
        );
      })}
    </ul>
  );
}
