import type { ComponentType, ReactNode } from 'react';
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
  OpponentSecurity,
} from './zones/OpponentZones';
import { DeckPile, DeckTools, EggPile, SecurityPile, TrashPile } from './zones/Piles';
import { PlayerBadge } from './zones/PlayerBadge';

interface Zones {
  Avatar: ComponentType;
  Breeding: ComponentType;
  Egg: ComponentType;
  Battle: ComponentType;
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
  Trash: () => <OpponentPile zone="trash" />,
  Tools: null,
  Deck: () => <OpponentPile zone="deck" />,
  Security: OpponentSecurity,
  Hand: OpponentHand,
};

/** A pile box: exactly one card high (+ 2 px padding, 1 px tile edge); the count is a badge. */
const pileCell =
  'grid h-[calc(var(--card-h)+0.875rem)] min-h-0 shrink-0 place-items-center overflow-hidden p-0.5';

/** Compact landscape: both fields are parts of ONE tilted table plane (`--table-transform`, game.css). */
const tablePlane =
  'compact:absolute compact:inset-x-(--table-side) compact:[transform:var(--table-transform)] compact:[backface-visibility:hidden] compact:will-change-transform';

/**
 * A field: every zone of the half except the hand and the avatar. `display: contents` normally, so
 * its cells sit in the half's grid. Compact landscape (ADR-041): its own grid at `--field-h`, one
 * part of the table plane tilted back about the own field's bottom edge (the pivot line
 * `--pivot-bottom` above the board bottom; the opponent field lies right above the own one and
 * turns about the same point). Own columns: breeding over the small egg deck | battle | ONE right
 * column as wide as the breeding column (`--col-w`): the security cards turned sideways and
 * stacked downward, below them trash | deck side by side (two `--pile-col` sub-columns); the
 * opponent's mirrored both ways. Hand and avatar are not part of the field: they stay flat (the
 * hand an arch over the battle area, `Hand`; the avatar beside the arch's outer end).
 */
function Field({ mirrored, children }: { mirrored: boolean; children: ReactNode }) {
  return (
    <div
      data-testid={mirrored ? 'opp-field' : 'own-field'}
      className={cn(
        'contents compact:grid compact:h-(--field-h) compact:gap-1',
        tablePlane,
        mirrored
          ? [
              "compact:bottom-[calc(var(--pivot-bottom)+var(--field-h)+var(--plane-gap))] compact:grid-cols-[var(--pile-col)_var(--pile-col)_minmax(0,1fr)_var(--col-w)] compact:grid-rows-[auto_minmax(0,1fr)] compact:[grid-template-areas:'deck_trash_battle_egg''security_security_battle_left'] compact:[transform-origin:50%_calc(100%+var(--field-h)+var(--plane-gap))]",
              // a slight dark gradient on the far edge
              'compact:after:pointer-events-none compact:after:absolute compact:after:inset-0 compact:after:rounded-lg compact:after:bg-linear-to-b compact:after:from-black/30 compact:after:to-transparent compact:after:to-40%',
            ]
          : "compact:bottom-(--pivot-bottom) compact:origin-bottom compact:grid-cols-[var(--col-w)_minmax(0,1fr)_var(--pile-col)_var(--pile-col)] compact:grid-rows-[minmax(0,1fr)_auto] compact:[grid-template-areas:'left_battle_security_security''egg_battle_trash_deck']",
      )}
    >
      {children}
    </div>
  );
}

/**
 * One board half after the human's sketch (columns: side | 3fr | 8fr | side, deck tools from md).
 * Rows: the upper part (left column breeding at the battle area's full height, the battle area over
 * the middle columns, right column avatar / trash) and the bottom row exactly one card high: egg
 * deck | security | hand | deck tools | deck. The reveal is a centred overlay (`RevealOverlay`).
 * `mirrored` renders the other seat's half both ways mirrored (its bottom row on top, its left
 * column on the right) with read-only zones (an empty tools column keeps both halves symmetric).
 * Cells are sized by the grid only; the upper row's minimum is the right column, from md it is an
 * fr row. Compact landscape (ADR-041): the half has no box; its `Field` is a tilted grid and the
 * hand a flat arch at the board edge (own: bottom, rising; opponent: top, hanging down), the
 * flat avatar beside it in the outer column's lane.
 */
export function PlayerHalf({
  mirrored = false,
  breedingTop = null,
}: {
  mirrored?: boolean;
  /** Above the breeding area in its column: the own phase button outside compact (Board). */
  breedingTop?: ReactNode;
}) {
  const z = mirrored ? THEIRS : MINE;
  // Test hooks: the own half's cells are `data-cell`, the opponent's `data-opp-cell`.
  const cell = (name: string) => (mirrored ? { 'data-opp-cell': name } : { 'data-cell': name });
  return (
    <div
      data-half={mirrored ? 'opponent' : 'player'}
      className={cn(
        'relative grid min-w-0 gap-1.5 md:min-h-0 md:flex-1 [--tools-w:22px] sm:[--tools-w:24px] md:[--tools-w:28px] compact:contents',
        mirrored
          ? // Phones (< md): no deck tools column (human 2026-10-24, the deck menu has the actions).
            "grid-cols-[calc(var(--card-w)+0.75rem)_minmax(0,8fr)_minmax(0,3fr)_calc(var(--card-w)+0.75rem)] grid-rows-[calc(var(--card-h)+0.875rem)_calc(var(--card-h)*1.6_+_3.625rem)] [grid-template-areas:'deck_hand_security_egg''right_battle_battle_left'] md:grid-cols-[calc(var(--card-w)+0.75rem)_var(--tools-w)_minmax(0,8fr)_minmax(0,3fr)_calc(var(--card-w)+0.75rem)] md:grid-rows-[calc(var(--card-h)+0.875rem)_minmax(calc(var(--card-h)*1.4_+_3.625rem),1fr)] md:[grid-template-areas:'deck_tools_hand_security_egg''right_battle_battle_battle_left']"
          : "grid-cols-[calc(var(--card-w)+0.75rem)_minmax(0,3fr)_minmax(0,8fr)_calc(var(--card-w)+0.75rem)] grid-rows-[calc(var(--card-h)*1.6_+_3.625rem)_calc(var(--card-h)+0.875rem)] [grid-template-areas:'left_battle_battle_right''egg_security_hand_deck'] md:grid-cols-[calc(var(--card-w)+0.75rem)_minmax(0,3fr)_minmax(0,8fr)_var(--tools-w)_calc(var(--card-w)+0.75rem)] md:grid-rows-[minmax(calc(var(--card-h)*1.4_+_3.625rem),1fr)_calc(var(--card-h)+0.875rem)] md:[grid-template-areas:'left_battle_battle_battle_right''egg_security_hand_tools_deck']",
      )}
    >
      <Field mirrored={mirrored}>
        {/* Breeding never clips (revision 5): a tilted card may paint over the neighbours. As tall
            as the battle area (human 2026-10-25: the avatar moved to the right column); outside
            compact the own phase button sits on top of it (`breedingTop`). */}
        <div
          {...cell('breeding')}
          className="relative z-10 flex min-h-0 min-w-0 flex-col gap-1.5 overflow-visible [grid-area:left]"
        >
          {breedingTop}
          <div className="min-h-0 flex-1">
            <z.Breeding />
          </div>
        </div>
        <div {...cell('battle')} className="min-h-0 min-w-0 overflow-hidden [grid-area:battle]">
          <z.Battle />
        </div>
        {/* The right column's trash sits at its inner end (the avatar above it, outside the
            field); compact: the trash | deck row of the right column, below the security. */}
        <GlassTile
          tone="neutral"
          {...cell('trash')}
          className={cn(
            pileCell,
            'pile-cards [grid-area:right] compact:[grid-area:trash]',
            mirrored ? 'self-start' : 'self-end',
          )}
        >
          <z.Trash />
        </GlassTile>
        <GlassTile
          tone="neutral"
          {...cell('egg')}
          className={cn(pileCell, 'half-cards [grid-area:egg]')}
        >
          <z.Egg />
        </GlassTile>
        <GlassTile
          tone="neutral"
          {...cell('security')}
          className="security-side min-h-0 min-w-0 overflow-hidden [grid-area:security]"
        >
          <z.Security />
        </GlassTile>
        <div
          {...cell('deck-tools')}
          // Phones (< md, also compact landscape): hidden, the deck's context menu has the actions.
          className="flex min-h-0 min-w-0 items-center justify-center [grid-area:tools] max-md:hidden compact:hidden"
        >
          {z.Tools && <z.Tools />}
        </div>
        <GlassTile
          tone="neutral"
          {...cell('deck')}
          className={cn(
            pileCell,
            'pile-cards [grid-area:deck]',
            mirrored ? 'self-start' : 'self-end',
          )}
        >
          <z.Deck />
        </GlassTile>
      </Field>
      {/*
        The avatar (no tile, no name, human 2026-10-25): in the right column above the trash
        (same grid area, kept clear of the trash by its margin), scaled to the free height. Compact
        landscape (human 2026-10-25): off the tilted field, flat in the right column's lane in the
        strip beyond the field — own: below trash | deck, as wide as the column at the field's near
        edge; opponent: above their trash | deck, as wide as the projected column at the far edge
        (`--far-side-edge`, `--far-scale`). Beside the hand cell, never over it; click-through.
      */}
      <div
        {...cell('avatar')}
        className={cn(
          'relative min-h-0 min-w-0 overflow-hidden [grid-area:right] compact:pointer-events-none compact:absolute compact:z-30 compact:m-0',
          mirrored
            ? 'mt-[calc(var(--card-h)+1.25rem)] compact:top-0 compact:left-[calc(var(--table-side)+var(--far-side-edge))] compact:h-[calc(var(--opp-hand-reserve)-2px)] compact:w-[calc(var(--col-w)*var(--far-scale))]'
            : 'mb-[calc(var(--card-h)+1.25rem)] compact:right-(--table-side) compact:bottom-0 compact:h-[calc(var(--pivot-bottom)-2px)] compact:w-(--col-w)',
        )}
      >
        <z.Avatar />
      </div>
      {/*
        Compact landscape: the hand is flat and leaves the grid — an arch centred over the battle area's
        span, at the board edge (own: rising from the bottom, opponent:
        hanging from the top; the opponent's edges follow the projected far edge, `--far-scale`).
        The cell lets pointers through; only the cards take them (`Hand`). It is only
        `--hand-drop-h` high (the strip below the field + 4 px, human 2026-10-25): the hand's drop
        rect barely reaches into the battle area; the cards stand on its bottom and overflow it.
      */}
      <div
        {...cell('hand')}
        className={cn(
          'min-h-0 min-w-0 overflow-hidden [grid-area:hand] compact:pointer-events-none compact:absolute compact:z-30 compact:overflow-visible',
          mirrored
            ? 'compact:top-0 compact:h-(--opp-hand-drop-h) compact:right-[calc(var(--table-side)+var(--far-battle-edge))] compact:left-[calc(var(--table-side)+var(--far-battle-edge))]'
            : 'compact:bottom-0 compact:h-(--hand-drop-h) compact:left-[calc(var(--table-side)+var(--col-w)+4px)] compact:right-[calc(var(--table-side)+var(--col-w)+4px)]',
        )}
      >
        <z.Hand />
      </div>
    </div>
  );
}
