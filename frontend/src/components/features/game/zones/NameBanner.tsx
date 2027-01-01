import type { ComponentProps } from 'react';
import { resolveGameCard, type Card } from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';
import { emWidthRef } from '@/lib/fitEm';
import { cn } from '@/lib/utils';
import { CardColorFill } from '../../cards/CardColorFill';
import { colorKey, textOnColors } from '../../cards/cardColors';
import { dualNames, isDualCard, optionSideColors } from '../../cards/dualCard';

// Separators of the selector's primitive: name / colours of a band, band / band.
const PART = '\u0001';
const BAND = '\u0002';

/**
 * A card's banner bands as one primitive for the store selector: "name, colours" per band. One
 * band in the card's colours; a dual "Digimon/Option" card gets two (human 2026-12-25): its
 * Digimon name in the card's colours, below it its Option name in the Option side's colours.
 * Bands without a known colour are left out (unknown ids).
 */
function bandsKey(card: Card | undefined): string {
  if (!card?.name) return '';
  const colors = colorKey(card.color);
  const bands: [string, string][] = isDualCard(card)
    ? dualNames(card.name).map((name, i) => [
        name,
        i === 0 ? colors : colorKey(optionSideColors(card)),
      ])
    : [[card.name, colors]];
  return bands
    .filter(([, c]) => c !== '')
    .map((band) => band.join(PART))
    .join(BAND);
}

/**
 * The colour a tab hanging under a card's banner at its right end continues: the last colour of
 * the lowest band (`StackCountTab`); '' for a card without a banner.
 */
export function bannerEndColor(card: Card | undefined): string {
  const lowest = bandsKey(card).split(BAND).at(-1)!;
  return lowest.split(PART)[1]?.split(',').at(-1) ?? '';
}

/**
 * The name's width in its own em on its clip box (`--name-w`), measured outside React
 * (`lib/fitEm.ts`); `.name-fit` in game.css turns it into the font size.
 */
const fitName = emWidthRef('--name-w', (el) => el.parentElement);

/**
 * Compact only (human 2026-12-25; the desktop was tried and dropped the same day): a card's name
 * on a 13 px banner in the card's colours, white or black text by contrast (`textOnColors`). Two bands, one below
 * the other, for a dual card (`bandsKey`). The caller places it (`className`) inside the card's
 * positioned box. Nothing for cards without a known colour (unknown ids). Pure presentation: a
 * primitive selector, no pointer events. A name too long for the band shrinks from 10 px down to
 * 7 px (`.name-fit`); what still does not fit is cut off at the right, without an ellipsis (human
 * 2027-01-01).
 */
export function NameBanner({
  cardId,
  className,
  ...props
}: { cardId: string } & Omit<ComponentProps<'span'>, 'children'>) {
  const key = useGameStore((s) => (s.ctx ? bandsKey(resolveGameCard(s.ctx, cardId)) : ''));
  if (!key) return null;
  const bands = key.split(BAND).map((band) => band.split(PART) as [string, string]);
  return (
    <span
      aria-hidden
      data-bands={bands.length}
      className={cn(
        'pointer-events-none absolute left-0 hidden flex-col select-none compact:flex',
        className,
      )}
      {...props}
    >
      {bands.map(([name, colors], i) => (
        <span
          key={i}
          data-band
          className="name-band relative flex h-[13px] items-center pr-[3px] pl-[2px]"
        >
          <CardColorFill colors={colors} />
          <span
            className={cn(
              'name-fit relative w-full overflow-hidden text-center leading-[13px] font-semibold whitespace-nowrap',
              textOnColors(colors),
            )}
          >
            <span ref={fitName} className="inline-block align-top">
              {name}
            </span>
          </span>
        </span>
      ))}
    </span>
  );
}
