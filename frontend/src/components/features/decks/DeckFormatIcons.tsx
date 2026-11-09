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
 * Staggered order and spots (human 2026-11-09): Standard top right, Highlander below left, Pauper
 * below right, Unlimited below left; 12 px icons stepping 11 px down, so neighbours overlap a little.
 */
const STAGGER: readonly { format: DeckFormat; spot: string }[] = [
  { format: 'standard', spot: 'right-0 top-0' },
  { format: 'highlander', spot: 'left-0 top-[14px]' },
  { format: 'pauper', spot: 'right-0 top-[22px]' },
  { format: 'unlimited', spot: 'left-0 top-[33px]' },
];

const ICON =
  'drop-shadow-[0_0_2px_rgba(0,0,0,0.9)] data-[allowed=false]:text-[coral] data-[allowed=true]:text-[aquamarine]';

/**
 * The deck's format icons (ADR-080), all the same size, aquamarine when `allowed` holds the format,
 * coral when not; label and native tooltip say why not (`formatBlockReason`, no card data needed).
 * `stagger` (deck tiles): a small zig-zag (see `STAGGER`) of 12 px icons. `row` (deck window title
 * bar, 36 px high): the same order as one inline row of 14 px icons. `copy` drops the test id (the
 * title bar's marquee repeat).
 */
export function DeckFormatIcons({
  main,
  egg,
  allowed,
  layout = 'stagger',
  copy = false,
  className,
}: {
  main: readonly string[];
  egg: readonly string[];
  allowed: readonly DeckFormat[];
  layout?: 'stagger' | 'row';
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
        row ? 'flex shrink-0 items-center gap-[3px]' : 'relative h-[45px] w-[22px] shrink-0',
        className,
      )}
    >
      {STAGGER.map(({ format, spot }) => {
        const label = formatStatusLabel(format, { main, egg }, allowed);
        return (
          <li key={format} className={row ? 'flex' : `absolute flex ${spot}`}>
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
