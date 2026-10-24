import type { ComponentType } from 'react';
import { cn } from '@/lib/utils';
import { GlassTile } from '../../atoms/GlassTile';
import { BattleArea, BreedingArea } from './zones/BattleArea';
import { Hand } from './zones/Hand';
import {
  OpponentAvatar,
  OpponentBattle,
  OpponentBreeding,
  OpponentHand,
  OpponentPile,
  OpponentReveal,
  OpponentSecurity,
} from './zones/OpponentZones';
import { DeckPile, DeckTools, EggPile, RevealArea, SecurityPile, TrashPile } from './zones/Piles';
import { PlayerBadge } from './zones/PlayerBadge';

interface Zones {
  Avatar: ComponentType;
  Breeding: ComponentType;
  Egg: ComponentType;
  Battle: ComponentType;
  Reveal: ComponentType;
  Trash: ComponentType;
  Tools: ComponentType | null;
  Deck: ComponentType;
  Security: ComponentType;
  Hand: ComponentType;
}

const MINE: Zones = {
  Avatar: PlayerBadge,
  Breeding: BreedingArea,
  Egg: EggPile,
  Battle: BattleArea,
  Reveal: RevealArea,
  Trash: TrashPile,
  Tools: DeckTools,
  Deck: DeckPile,
  Security: SecurityPile,
  Hand,
};

const THEIRS: Zones = {
  Avatar: OpponentAvatar,
  Breeding: OpponentBreeding,
  Egg: () => <OpponentPile zone="eggDeck" />,
  Battle: OpponentBattle,
  Reveal: OpponentReveal,
  Trash: () => <OpponentPile zone="trash" />,
  Tools: null,
  Deck: () => <OpponentPile zone="deck" />,
  Security: OpponentSecurity,
  Hand: OpponentHand,
};

/** A pile box: exactly one card high (+ 2 px padding, 1 px tile edge); the count is a badge. */
const pileCell =
  'grid h-[calc(var(--card-h)+0.875rem)] min-h-0 shrink-0 place-items-center overflow-hidden p-0.5';

/**
 * One board half after the human's sketch (columns: side | 3fr | 8fr | tools | side). Rows: the
 * upper part (left column avatar / breeding, the battle area over the middle columns, right
 * column reveal / trash) and the bottom row exactly one card high: egg deck | security | hand |
 * deck tools | deck. The deck tools are a narrow vertical column between hand and deck (human
 * 2026-10-24), so the reveal cell takes the right column's free height. `mirrored` renders the
 * other seat's half both ways mirrored (its bottom row on top, its left column on the right) with
 * read-only zones (an empty tools column keeps both halves symmetric). Cells are sized by the grid
 * only; the upper row's minimum is the right column, from md it is an fr row.
 */
export function PlayerHalf({ mirrored = false }: { mirrored?: boolean }) {
  const z = mirrored ? THEIRS : MINE;
  // Test hooks: the own half's cells are `data-cell`, the opponent's `data-opp-cell`.
  const cell = (name: string) => (mirrored ? { 'data-opp-cell': name } : { 'data-cell': name });
  return (
    <div
      data-half={mirrored ? 'opponent' : 'player'}
      className={cn(
        'relative grid min-w-0 gap-1.5 md:min-h-0 md:flex-1 [--tools-w:22px] sm:[--tools-w:24px] md:[--tools-w:28px]',
        mirrored
          ? "grid-cols-[calc(var(--card-w)+0.75rem)_var(--tools-w)_minmax(0,8fr)_minmax(0,3fr)_calc(var(--card-w)+0.75rem)] grid-rows-[calc(var(--card-h)+0.875rem)_calc(var(--card-h)*1.6_+_3.625rem)] [grid-template-areas:'deck_tools_hand_security_egg''right_battle_battle_battle_left'] md:grid-rows-[calc(var(--card-h)+0.875rem)_minmax(calc(var(--card-h)*1.4_+_3.625rem),1fr)]"
          : "grid-cols-[calc(var(--card-w)+0.75rem)_minmax(0,3fr)_minmax(0,8fr)_var(--tools-w)_calc(var(--card-w)+0.75rem)] grid-rows-[calc(var(--card-h)*1.6_+_3.625rem)_calc(var(--card-h)+0.875rem)] [grid-template-areas:'left_battle_battle_battle_right''egg_security_hand_tools_deck'] md:grid-rows-[minmax(calc(var(--card-h)*1.4_+_3.625rem),1fr)_calc(var(--card-h)+0.875rem)]",
      )}
    >
      <div
        className={cn(
          'flex min-h-0 min-w-0 gap-1.5 [grid-area:left]',
          mirrored ? 'flex-col-reverse' : 'flex-col',
        )}
      >
        {/* No tile (human 2026-10-24): just the sprite (and the name) in a fixed-height box. */}
        <div
          {...cell('avatar')}
          className="h-[calc(var(--card-h)*0.3+0.5rem)] min-h-0 shrink-0 overflow-hidden"
        >
          <z.Avatar />
        </div>
        {/* Breeding never clips (revision 5): a tilted card may paint over the neighbours. */}
        <div {...cell('breeding')} className="relative z-10 min-h-0 flex-1 overflow-visible">
          <z.Breeding />
        </div>
      </div>
      <div {...cell('battle')} className="min-h-0 min-w-0 overflow-hidden [grid-area:battle]">
        <z.Battle />
      </div>
      <div
        className={cn(
          'flex min-h-0 min-w-0 gap-1.5 overflow-hidden [grid-area:right]',
          mirrored ? 'flex-col-reverse' : 'flex-col',
        )}
      >
        <GlassTile
          tone="neutral"
          {...cell('reveal')}
          className="min-h-[calc(var(--card-h)*0.4+0.5rem)] flex-1 overflow-hidden p-0.5"
        >
          <z.Reveal />
        </GlassTile>
        <GlassTile tone="neutral" {...cell('trash')} className={pileCell}>
          <z.Trash />
        </GlassTile>
      </div>
      <div
        {...cell('deck-tools')}
        className="flex min-h-0 min-w-0 items-center justify-center [grid-area:tools]"
      >
        {z.Tools && <z.Tools />}
      </div>
      <GlassTile tone="neutral" {...cell('egg')} className={cn(pileCell, '[grid-area:egg]')}>
        <z.Egg />
      </GlassTile>
      <GlassTile
        tone="neutral"
        {...cell('security')}
        className="min-h-0 min-w-0 overflow-hidden [grid-area:security]"
      >
        <z.Security />
      </GlassTile>
      <div {...cell('hand')} className="min-h-0 min-w-0 overflow-hidden [grid-area:hand]">
        <z.Hand />
      </div>
      <GlassTile tone="neutral" {...cell('deck')} className={cn(pileCell, '[grid-area:deck]')}>
        <z.Deck />
      </GlassTile>
    </div>
  );
}
