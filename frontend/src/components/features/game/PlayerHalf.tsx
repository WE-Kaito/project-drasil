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

/** Compact: the egg deck / deck cell fills its pile row; count, pile and leeway from the top. */
const compactPileCell = 'compact:h-auto compact:self-stretch compact:place-items-[start_center]';

/** Compact landscape: both fields are parts of ONE tilted table plane (`--table-transform`, game.css). */
const tablePlane =
  'compact:absolute compact:inset-x-(--table-side) compact:[transform:var(--table-transform)] compact:[backface-visibility:hidden] compact:will-change-transform';

/**
 * A field: every zone of the half except the hand. `display: contents` normally, so
 * its cells sit in the half's grid. Compact landscape (ADR-041): its own grid at `--field-h`, one
 * part of the table plane tilted back about the own field's bottom edge (the pivot line
 * `--pivot-bottom` above the board bottom; the opponent field lies right above the own one and
 * turns about the same point). Own columns (human 2026-11-05, divergence #86): a left column
 * (`--col-w`): breeding over egg deck | deck side by side (two `--pile-col` sub-columns, each
 * count above its pile, free space below that belongs to the bottom drop zone) | battle | a right
 * column as wide: the security cards turned sideways and stacked downward, below them the trash
 * alone at the column's width, out of the grid flow and moved down to the board edge (into the
 * strip beyond the field, where the avatar was), so the security takes the freed height; the opponent's
 * mirrored vertically only (human 2026-10-25: same columns, rows flipped). The hand is not part of
 * the field: it stays flat (an arch over the battle area, `Hand`); the avatar lies in the plane
 * just outside the field's right edge (human 2026-11-05).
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
              "compact:bottom-[calc(var(--pivot-bottom)+var(--field-h)+var(--plane-gap))] compact:grid-cols-[var(--pile-col)_var(--pile-col)_minmax(0,1fr)_var(--col-w)] compact:grid-rows-[var(--pile-row-h)_minmax(0,1fr)] compact:[grid-template-areas:'egg_deck_battle_security''left_left_battle_security'] compact:[transform-origin:50%_calc(100%+var(--field-h)+var(--plane-gap))]",
              // a slight dark gradient on the far edge
              'compact:after:pointer-events-none compact:after:absolute compact:after:inset-0 compact:after:rounded-lg compact:after:bg-linear-to-b compact:after:from-black/30 compact:after:to-transparent compact:after:to-40%',
            ]
          : "compact:bottom-(--pivot-bottom) compact:origin-bottom compact:grid-cols-[var(--pile-col)_var(--pile-col)_minmax(0,1fr)_var(--col-w)] compact:grid-rows-[minmax(0,1fr)_var(--pile-row-h)] compact:[grid-template-areas:'left_left_battle_security''egg_deck_battle_security']",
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
 * rising; opponent: top, hanging down), the flat avatar beside it in the outer column's lane.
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
            compact `breedingEdge` sits on its middle-line side (own: top, opponent: bottom). */}
          <div
            {...cell('breeding')}
            className="relative z-10 flex min-h-0 min-w-0 flex-col gap-1.5 overflow-visible [grid-area:left]"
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
          {/* The bottom row's trash, right of the hand (human 2026-11-05); compact: the right
            column's only pile below the security, as wide as it (`trash-cards`), absolutely
            positioned in the field's plane down to the board edge (own: the bottom, opponent:
            the top), reaching into the strip beyond the field the avatar left. */}
          <GlassTile
            tone="neutral"
            {...cell('trash')}
            ref={marker('trash')}
            className={cn(
              pileCell,
              'trash-pane trash-cards [grid-area:trash] compact:absolute compact:right-0 compact:h-(--trash-cell-h) compact:w-(--col-w) compact:[grid-area:auto]',
              mirrored
                ? 'self-start compact:top-[calc(2px-var(--opp-hand-reserve))]'
                : 'self-end compact:bottom-[calc(2px-var(--pivot-bottom))]',
            )}
          >
            <z.Trash />
          </GlassTile>
          {/* Compact: egg deck | deck side by side below the breeding area, the count above each
            pile, the free space below it part of the pile's bottom drop zone (`Piles`). */}
          <GlassTile
            tone="neutral"
            {...cell('egg')}
            className={cn(pileCell, compactPileCell, 'ice-pane pile-cards [grid-area:egg]')}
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
              mirrored
                ? 'compact:mt-[calc(var(--trash-cell-h)-var(--opp-hand-reserve)+6px)]'
                : 'compact:mb-[calc(var(--trash-cell-h)-var(--pivot-bottom)+6px)]',
            )}
          >
            <z.Security />
          </GlassTile>
          <GlassTile
            tone="neutral"
            {...cell('deck')}
            className={cn(
              pileCell,
              compactPileCell,
              'ice-pane pile-cards [grid-area:deck]',
              mirrored ? 'self-start' : 'self-end',
            )}
          >
            <z.Deck />
          </GlassTile>
          {/*
          The avatar (no tile, human 2026-10-25): the outer end of the bottom row, below the
          security column and as wide as it, one card high; the sprite (≤ 128 px) is centred in the
          cell, the name at its end (human 2026-11-07, #102; compact: sideways beside the trash,
          so the cell does not clip there). Compact
          landscape (human 2026-11-05): out of the grid flow, in the table plane just right of the
          field's edge (the board's right side column, like the phase button), so the trash can
          take the right column's lane down to the board edge. Own: its top edge on the trash's
          top edge; opponent: mirrored through the middle line, its bottom edge on their trash's
          bottom edge (the edge facing the middle). Click-through.
        */}
          <div
            {...cell('avatar')}
            className={cn(
              'relative min-h-0 min-w-0 overflow-hidden [grid-area:avatar] compact:overflow-visible compact:pointer-events-none compact:absolute compact:left-[calc(100%+2px)] compact:z-30 compact:h-[calc(var(--pivot-bottom)-2px)] compact:w-[calc(var(--table-side)-4px)] compact:[grid-area:auto]',
              mirrored
                ? 'compact:bottom-[calc(100%+var(--opp-hand-reserve)-2px-var(--trash-cell-h))]'
                : 'compact:top-[calc(100%+var(--pivot-bottom)-2px-var(--trash-cell-h))]',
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
              ? 'compact:top-0 compact:h-(--opp-hand-drop-h) compact:right-[calc(var(--table-side)+var(--far-battle-edge))] compact:left-[calc(var(--table-side)+var(--far-battle-edge))]'
              : 'compact:bottom-0 compact:h-(--hand-drop-h) compact:left-[calc(var(--table-side)+var(--col-w)+4px)] compact:right-[calc(var(--table-side)+var(--col-w)+4px)]',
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
