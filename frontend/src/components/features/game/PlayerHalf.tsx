import { zoneMarkerId, type MarkerZone } from '@drasil/shared';
import type { ComponentType, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { registerCardRef } from '../../../state/cardRegistry';
import { useGameStore } from '../../../state/gameStore';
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
import { DeckPile, EggPile, SecurityPile, TrashPile } from './zones/Piles';
import { HiddenPeekLayer, PilePeekLayer } from './zones/PilePeek';
import { PlayerBadge } from './zones/PlayerBadge';
import { HalfSideContext } from './zones/halfSide';
import { useGameSession } from './useGameRelay';

interface Zones {
  Avatar: ComponentType;
  Breeding: ComponentType;
  Egg: ComponentType;
  Battle: ComponentType;
  Trash: ComponentType;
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
  Deck: () => <OpponentPile zone="deck" />,
  Security: OpponentSecurity,
  Hand: OpponentHand,
};

/** A pile box: exactly one card high (+ 2 px padding, 1 px tile edge); the count is a badge. */
const pileCell =
  'grid h-[calc(var(--card-h)+0.875rem)] min-h-0 shrink-0 place-items-center overflow-hidden p-0.5';

/**
 * Compact (human 2026-11-15, #139): the side piles out of the grid flow, above the opponent
 * field's far-edge shade (`z-1`; it would otherwise veil the parts of their trash and deck that
 * lie on the field).
 */
const sidePileBox = 'compact:absolute compact:z-[1] compact:[grid-area:auto]';

/** Trash and deck: full size, each card as wide as the turned security cards (`trash-cards`). */
const sidePile = `trash-cards compact:h-(--trash-cell-h) ${sidePileBox}`;

/** Compact: the vertical margin of the security and the breeding column, 4 px off the trash / deck. */
const sideColumnEnd = (mirrored: boolean) =>
  mirrored
    ? 'compact:mt-[calc(var(--trash-cell-h)-var(--opp-hand-reserve)+6px)]'
    : 'compact:mb-[calc(var(--trash-cell-h)-var(--pivot-bottom)+6px)]';

/** Compact landscape: both fields are parts of ONE tilted table plane (`--table-transform`, game.css). */
const tablePlane =
  'compact:absolute compact:left-(--table-side) compact:right-(--table-side-r) compact:[transform:var(--table-transform)] compact:[backface-visibility:hidden] compact:will-change-transform';

/**
 * A field: every zone of the half except the hand. `display: contents` normally, so
 * its cells sit in the half's grid. Compact landscape (ADR-041): its own grid at `--field-h`, one
 * part of the table plane tilted back about the own field's bottom edge (the pivot line
 * `--pivot-bottom` above the board bottom; the opponent field lies right above the own one and
 * turns about the same point). Own columns (human 2026-11-05, divergence #86; sides swapped by
 * the human 2026-11-15, #135; right column reworked, #139): a left column (`--col-w`): the
 * security cards turned sideways and stacked downward, below them the trash alone at the
 * column's width, out of the grid flow and moved down to the board edge (into the strip beyond
 * the field), so the security takes the freed height | battle | a right column as wide: the
 * breeding area exactly as tall as the security, below it the deck like the trash (full size,
 * down to the board edge). Outside the field's right edge, in the right side column: the egg deck
 * centred on the seam between breeding area and deck, below it the avatar down to the board
 * edge. The opponent's mirrored vertically only (human 2026-10-25: same columns, rows flipped).
 * The hand is not part of the field: it stays flat (an arch over the battle area, `Hand`).
 */
function Field({ mirrored, children }: { mirrored: boolean; children: ReactNode }) {
  return (
    <div
      data-testid={mirrored ? 'opp-field' : 'own-field'}
      className={cn(
        "contents compact:grid compact:h-(--field-h) compact:grid-cols-[var(--col-w)_minmax(0,1fr)_var(--col-w)] compact:grid-rows-[minmax(0,1fr)] compact:gap-1 compact:[grid-template-areas:'security_battle_left']",
        tablePlane,
        mirrored
          ? [
              'compact:bottom-[calc(var(--pivot-bottom)+var(--field-h)+var(--plane-gap))] compact:[transform-origin:50%_calc(100%+var(--field-h)+var(--plane-gap))]',
              // a slight dark gradient on the far edge
              'compact:after:pointer-events-none compact:after:absolute compact:after:inset-0 compact:after:rounded-lg compact:after:bg-linear-to-b compact:after:from-black/30 compact:after:to-transparent compact:after:to-40%',
            ]
          : 'compact:bottom-(--pivot-bottom) compact:origin-bottom',
      )}
    >
      {children}
    </div>
  );
}

/**
 * One board half after the human's sketch (revision 2026-10-25, sides swapped by the human
 * 2026-11-05, divergence #86). Rows: the upper part (left column the security turned sideways at
 * normal card size, `--sec-col` = one card height wide, the battle area, right column breeding at
 * the battle area's full height with `breedingEdge` on the middle-line side) and the bottom row exactly one card
 * high: avatar | trash | hand | deck | egg deck (the avatar below the security column, as wide as
 * it; the egg deck below the breeding column). The reveal is a centred overlay (`RevealOverlay`). `mirrored` renders
 * the other seat's half mirrored vertically only (human 2026-10-25: its bottom row on top, every
 * column on the same side as the own) with read-only zones. No deck tools column (human 2026-10-27: the deck's reveal button sits on the
 * deck, mill is in the deck menu), so the hand takes the width. Cells are sized by
 * the grid only; from md the upper row is an fr row. Compact landscape (ADR-041): the half has no
 * box; its `Field` is a tilted grid and the hand a flat arch at the board edge (own: bottom,
 * rising; opponent: top, hanging down), the avatar in the right side column beside the breeding
 * column (#135).
 */
export function PlayerHalf({
  mirrored = false,
  breedingEdge = null,
}: {
  mirrored?: boolean;
  /**
   * In the breeding column on the side facing the middle line (own: above the breeding area,
   * opponent: below it), outside compact (Board, human 2026-11-06, divergence #96): the own half
   * gets UNSUSPEND ALL (or its placeholder), the opponent half the phase button.
   */
  breedingEdge?: ReactNode;
}) {
  // Spectators (ADR-081): both halves are read-only opponent-style zones; the bottom one in the
  // own orientation (`HalfSideContext` bottom).
  const spectator = useGameSession((s) => s.spectator);
  const z = mirrored || spectator ? THEIRS : MINE;
  // Whole-zone indicator targets (ADR-049): the cell registers under the zone's marker id.
  const ownSeat = useGameStore((s) => s.seat);
  const seat = mirrored ? (ownSeat === 0 ? 1 : 0) : ownSeat;
  const marker = (zone: MarkerZone) => registerCardRef(zoneMarkerId(seat, zone));
  // Test hooks: the own half's cells are `data-cell`, the opponent's `data-opp-cell`.
  const cell = (name: string) => (mirrored ? { 'data-opp-cell': name } : { 'data-cell': name });
  return (
    <HalfSideContext value={mirrored ? 'top' : 'bottom'}>
      <div
        data-half={mirrored ? 'opponent' : 'player'}
        data-readonly={mirrored || spectator || undefined}
        className={cn(
          'relative grid min-w-0 gap-1.5 md:min-h-0 md:flex-1 [--pile-w:calc(var(--card-w)+0.75rem)] [--sec-col:calc(var(--card-h)+0.875rem)] compact:contents',
          mirrored
            ? "grid-cols-[var(--sec-col)_var(--pile-w)_minmax(0,1fr)_var(--pile-w)_var(--pile-w)] grid-rows-[calc(var(--card-h)+0.875rem)_calc(var(--card-h)*1.6_+_3.625rem)] [grid-template-areas:'avatar_trash_hand_deck_egg''security_battle_battle_battle_left'] md:grid-rows-[calc(var(--card-h)+0.875rem)_minmax(calc(var(--card-h)*1.4_+_3.625rem),1fr)]"
            : "grid-cols-[var(--sec-col)_var(--pile-w)_minmax(0,1fr)_var(--pile-w)_var(--pile-w)] grid-rows-[calc(var(--card-h)*1.6_+_3.625rem)_calc(var(--card-h)+0.875rem)] [grid-template-areas:'security_battle_battle_battle_left''avatar_trash_hand_deck_egg'] md:grid-rows-[minmax(calc(var(--card-h)*1.4_+_3.625rem),1fr)_calc(var(--card-h)+0.875rem)]",
        )}
      >
        <Field mirrored={mirrored}>
          {/* Breeding never clips (revision 5): a tilted card may paint over the neighbours. As tall
            as the battle area (human 2026-10-25: the avatar moved to the right column); outside
            compact `breedingEdge` sits on its middle-line side (own: top, opponent: bottom).
            Compact: exactly as tall as the security column (#139), the deck below it. */}
          <div
            {...cell('breeding')}
            className={cn(
              'relative z-10 flex min-h-0 min-w-0 flex-col gap-1.5 overflow-visible [grid-area:left]',
              sideColumnEnd(mirrored),
            )}
          >
            {!mirrored && breedingEdge}
            <div className="min-h-0 flex-1">
              <z.Breeding />
            </div>
            {mirrored && breedingEdge}
          </div>
          <div
            {...cell('battle')}
            ref={marker('battleArea')}
            className="min-h-0 min-w-0 overflow-hidden [grid-area:battle]"
          >
            <z.Battle />
          </div>
          {/* The bottom row's trash, right of the hand (human 2026-11-05); compact: the left
            column's only pile below the security (#135; before: the right column), as wide as
            it (`trash-cards`), absolutely positioned in the field's plane down to the board edge
            (own: the bottom, opponent: the top), reaching into the strip beyond the field. */}
          <GlassTile
            tone="neutral"
            {...cell('trash')}
            ref={marker('trash')}
            className={cn(
              pileCell,
              sidePile,
              'trash-pane [grid-area:trash] compact:left-0 compact:w-(--col-w)',
              mirrored
                ? 'self-start compact:top-[calc(2px-var(--opp-hand-reserve))]'
                : 'self-end compact:bottom-[calc(2px-var(--pivot-bottom))]',
            )}
          >
            <z.Trash />
          </GlassTile>
          {/* Compact (human 2026-11-15, #139): the egg deck full size in the right side column,
            1 px outside the field's right edge (wider than the column: its outer part may run
            past the board edge), vertically centred on the seam between breeding area and deck
            (half beside each); its count a badge. */}
          <GlassTile
            tone="neutral"
            {...cell('egg')}
            className={cn(
              pileCell,
              sidePile,
              'ice-pane [grid-area:egg] compact:left-[calc(100%+1px)] compact:w-[calc(var(--trash-card-w)+6px)]',
              mirrored
                ? 'compact:top-[calc(var(--trash-cell-h)/2-var(--opp-hand-reserve)+4px)]'
                : 'compact:bottom-[calc(var(--trash-cell-h)/2-var(--pivot-bottom)+4px)]',
            )}
          >
            <z.Egg />
          </GlassTile>
          <GlassTile
            tone="neutral"
            {...cell('security')}
            ref={marker('security')}
            className={cn(
              'security-side min-h-0 min-w-0 overflow-hidden [grid-area:security]',
              mirrored ? 'security-pane-opp' : 'security-pane-own',
              // compact: down to 4 px above the trash, which reaches into the strip beyond the field
              sideColumnEnd(mirrored),
            )}
          >
            <z.Security />
          </GlassTile>
          {/* Compact (human 2026-11-15, #139): the deck like the trash, mirrored — full size below
            the breeding area, absolutely positioned down to the board edge (own: the bottom,
            opponent: the top), reaching into the strip beyond the field. */}
          <GlassTile
            tone="neutral"
            {...cell('deck')}
            className={cn(
              pileCell,
              sidePile,
              'ice-pane [grid-area:deck] compact:right-0 compact:w-(--col-w)',
              mirrored
                ? 'self-start compact:top-[calc(2px-var(--opp-hand-reserve))]'
                : 'self-end compact:bottom-[calc(2px-var(--pivot-bottom))]',
            )}
          >
            <z.Deck />
          </GlassTile>
          {/*
          The avatar (no tile, human 2026-10-25): the outer end of the bottom row, below the
          security column and as wide as it, one card high; the sprite (≤ 128 px) is centred in the
          cell, the name at its end (human 2026-11-07, #102; compact: no name in the cell, #138 —
          the top seat's name stands at the right end of its hand cell, the own one is not shown). Compact
          landscape (human 2026-11-05): out of the grid flow, in the table plane just right of the
          field's edge (the board's right side column). Since #139 (human 2026-11-15) in the
          corner below the egg deck and right of the deck: own from 2 px below the egg deck down
          to 2 px above the board edge, as wide as the egg deck; opponent mirrored. The sprite is the largest square in it; the opponent's name runs
          sideways right of it (#138).
          Click-through.
        */}
          <div
            {...cell('avatar')}
            className={cn(
              'relative min-h-0 min-w-0 overflow-hidden [grid-area:avatar] compact:overflow-visible compact:pointer-events-none compact:absolute compact:left-[calc(100%+1px)] compact:z-30 compact:h-[calc(var(--trash-cell-h)/2)] compact:w-[calc(var(--trash-card-w)+6px)] compact:[grid-area:auto]',
              mirrored
                ? 'compact:top-[calc(2px-var(--opp-hand-reserve))]'
                : 'compact:bottom-[calc(2px-var(--pivot-bottom))]',
            )}
          >
            <z.Avatar />
          </div>
          {/* Another seat's "Look at top card", face down (divergence #125, ADR-085). */}
          {(mirrored || spectator) && <HiddenPeekLayer seat={seat} />}
        </Field>
        {/*
        Compact landscape: the hand is flat and leaves the grid — an arch centred over the battle area's
        span, at the board edge (own: rising from the bottom, opponent:
        hanging from the top; the opponent's edges follow the projected far edge, `--far-scale`).
        The cell lets pointers through; only the cards take them (`Hand`). It is only
        `--hand-drop-h` high (the strip below the field + 4 px); the cards stand on its bottom and
        overflow it. As a drop target the cell's rect is not used: `BoardDnd` takes the whole strip
        below the battle area's rendered rect (human 2026-10-26).
      */}
        <div
          {...cell('hand')}
          className={cn(
            'min-h-0 min-w-0 overflow-hidden [grid-area:hand] compact:pointer-events-none compact:absolute compact:z-30 compact:overflow-visible',
            mirrored
              ? 'compact:top-0 compact:h-(--opp-hand-drop-h) compact:right-[calc(var(--table-side-r)+var(--far-battle-edge))] compact:left-[calc(var(--table-side)+var(--far-battle-edge))]'
              : 'compact:bottom-0 compact:h-(--hand-drop-h) compact:left-[calc(var(--table-side)+var(--col-w)+4px)] compact:right-[calc(var(--table-side-r)+var(--col-w)+4px)]',
          )}
        >
          <z.Hand />
        </div>
        {/* "Look at top card" (divergence #120): own seat only, never for spectators; face up and
          draggable (#125). */}
        {!mirrored && !spectator && <PilePeekLayer />}
      </div>
    </HalfSideContext>
  );
}
