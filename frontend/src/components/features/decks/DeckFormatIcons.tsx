import {
  DECK_FORMATS,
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
 * The deck tile's format column (ADR-080): Standard, Unlimited, Highlander, Pauper top to bottom,
 * aquamarine when the deck's server-computed `allowedFormats` holds the format, coral when not;
 * label and native tooltip say why not (`formatBlockReason`, no card data needed).
 */
export function DeckFormatIcons({
  main,
  egg,
  allowed,
  className,
  iconClassName,
}: {
  main: readonly string[];
  egg: readonly string[];
  allowed: readonly DeckFormat[];
  className?: string;
  iconClassName?: string;
}) {
  return (
    <ul
      aria-label="Formats"
      data-testid="deck-formats"
      className={cn('flex flex-col items-center justify-center', className)}
    >
      {DECK_FORMATS.map((format) => {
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
              className={cn(
                'size-[14px] drop-shadow-[0_0_2px_rgba(0,0,0,0.9)] data-[allowed=false]:text-[coral] data-[allowed=true]:text-[aquamarine]',
                iconClassName,
              )}
            />
          </li>
        );
      })}
    </ul>
  );
}
