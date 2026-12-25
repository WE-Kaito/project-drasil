import type { ComponentProps } from 'react';
import { resolveGameCard } from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';
import { cn } from '@/lib/utils';
import { CardColorFill } from '../../cards/CardColorFill';
import { colorKey, textOnColors } from '../../cards/cardColors';

/**
 * Compact only (human 2026-12-25): a card's name on a 13 px banner in the card's colours, white
 * or black text by contrast (`textOnColors`). The caller places it (`className`) inside the card's
 * positioned box. Nothing for cards without a known colour (unknown ids). Pure presentation:
 * primitive selectors, no pointer events.
 */
export function NameBanner({
  cardId,
  className,
  ...props
}: { cardId: string } & Omit<ComponentProps<'span'>, 'children'>) {
  const name = useGameStore((s) => (s.ctx ? (resolveGameCard(s.ctx, cardId)?.name ?? '') : ''));
  const colors = useGameStore((s) =>
    s.ctx ? colorKey(resolveGameCard(s.ctx, cardId)?.color ?? []) : '',
  );
  if (!name || !colors) return null;
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute left-0 hidden h-[13px] items-center px-[3px] select-none compact:flex',
        className,
      )}
      {...props}
    >
      <CardColorFill colors={colors} />
      <span
        className={cn(
          'relative w-full truncate text-center text-[10px] leading-[13px] font-semibold',
          textOnColors(colors),
        )}
      >
        {name}
      </span>
    </span>
  );
}
