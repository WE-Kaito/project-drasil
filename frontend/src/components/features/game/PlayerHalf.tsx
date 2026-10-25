import { useEffect, useRef, type ComponentType, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useCompact } from '../../../state/compact';
import { hoverStore } from '../../../state/hoverStore';
import { GlassTile } from '../../atoms/GlassTile';
import { boardUi, useBoardUi } from './boardUiStore';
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
 * The own bottom row (egg | security | hand | tools | deck). Normally `display: contents`, so its
 * cells sit in the half's grid. Compact landscape (ADR-041): a bottom sheet of one card height
 * that only peeks out (top half of the cards); a tap on it or a swipe up expands it over the
 * battle area, a tap outside or a swipe down collapses it; a card drag out of it expands it while
 * the drag runs (`BoardDnd`).
 */
function PeekSheet({ children }: { children: ReactNode }) {
  const compact = useCompact();
  const open = useBoardUi((s) => s.sheetOpen) && compact;
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || ref.current?.contains(target)) return;
      // Menus, dialogs and the page bar handle their own taps.
      if (target.closest('[data-floating-ui-portal], [data-dialog-overlay], dialog, nav')) return;
      boardUi.set({ sheetOpen: false });
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);
  return (
    <div
      ref={ref}
      data-testid="peek-sheet"
      data-open={open}
      role={compact ? 'region' : undefined}
      aria-label={compact ? 'Bottom row' : undefined}
      onClick={() => compact && !open && boardUi.set({ sheetOpen: true })}
      onPointerDown={(event) => {
        start.current = event.clientY;
      }}
      onPointerMove={(event) => {
        if (!compact || start.current === null || hoverStore.getSnapshot().dragging) return;
        const dy = event.clientY - start.current;
        if (Math.abs(dy) < 20) return;
        boardUi.set({ sheetOpen: dy < 0 });
        start.current = null;
      }}
      onPointerUp={() => {
        start.current = null;
      }}
      className={cn(
        'contents',
        'compact:relative compact:z-30 compact:flex compact:h-[calc(var(--card-h)+0.875rem)] compact:min-w-0 compact:gap-1 compact:self-start compact:transition-transform compact:duration-200 compact:[grid-area:sheet]',
        // Expanded: up by the hidden part (sheet height − the 45 px peek).
        'compact:data-[open=true]:-translate-y-[calc(var(--card-h)+0.875rem-45px)]',
      )}
    >
      {children}
    </div>
  );
}

/** The bottom row's wrapper: the own half's peek sheet, plain `contents` on the opponent half. */
function BottomRow({ mirrored, children }: { mirrored: boolean; children: ReactNode }) {
  return mirrored ? <div className="contents">{children}</div> : <PeekSheet>{children}</PeekSheet>;
}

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
  const half = (
    <div
      data-half={mirrored ? 'opponent' : 'player'}
      className={cn(
        'relative grid min-w-0 gap-1.5 md:min-h-0 md:flex-1 [--tools-w:22px] sm:[--tools-w:24px] md:[--tools-w:28px]',
        mirrored &&
          'compact:absolute compact:inset-x-0 compact:bottom-0 compact:origin-bottom compact:[transform:rotateX(var(--opp-tilt))] compact:[backface-visibility:hidden] compact:will-change-transform compact:after:pointer-events-none compact:after:absolute compact:after:inset-0 compact:after:rounded-lg compact:after:bg-linear-to-b compact:after:from-black/30 compact:after:to-transparent compact:after:to-40%',
        mirrored
          ? // Phones (< md): no deck tools column (human 2026-10-24, the deck menu has the actions).
            "grid-cols-[calc(var(--card-w)+0.75rem)_minmax(0,8fr)_minmax(0,3fr)_calc(var(--card-w)+0.75rem)] grid-rows-[calc(var(--card-h)+0.875rem)_calc(var(--card-h)*1.6_+_3.625rem)] [grid-template-areas:'deck_hand_security_egg''right_battle_battle_left'] md:grid-cols-[calc(var(--card-w)+0.75rem)_var(--tools-w)_minmax(0,8fr)_minmax(0,3fr)_calc(var(--card-w)+0.75rem)] md:grid-rows-[calc(var(--card-h)+0.875rem)_minmax(calc(var(--card-h)*1.4_+_3.625rem),1fr)] md:[grid-template-areas:'deck_tools_hand_security_egg''right_battle_battle_battle_left']"
          : "grid-cols-[calc(var(--card-w)+0.75rem)_minmax(0,3fr)_minmax(0,8fr)_calc(var(--card-w)+0.75rem)] grid-rows-[calc(var(--card-h)*1.6_+_3.625rem)_calc(var(--card-h)+0.875rem)] [grid-template-areas:'left_battle_battle_right''egg_security_hand_deck'] md:grid-cols-[calc(var(--card-w)+0.75rem)_minmax(0,3fr)_minmax(0,8fr)_var(--tools-w)_calc(var(--card-w)+0.75rem)] md:grid-rows-[minmax(calc(var(--card-h)*1.4_+_3.625rem),1fr)_calc(var(--card-h)+0.875rem)] md:[grid-template-areas:'left_battle_battle_battle_right''egg_security_hand_tools_deck']",
        // Compact landscape (ADR-041): narrow left column, battle, reveal + trash column on the
        // right over both rows; the bottom row is a peek sheet (45 px visible) under left + battle.
        !mirrored &&
          "compact:min-h-0 compact:flex-1 compact:grid-cols-[calc(var(--card-w)+0.75rem)_minmax(0,1fr)_calc(var(--card-w)+0.75rem)] compact:grid-rows-[minmax(0,1fr)_45px] compact:gap-1 compact:overflow-hidden compact:[grid-template-areas:'left_battle_right''sheet_sheet_right']",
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
      <BottomRow mirrored={mirrored}>
        <GlassTile
          tone="neutral"
          {...cell('egg')}
          className={cn(pileCell, '[grid-area:egg] compact:w-[calc(var(--card-w)+0.75rem)]')}
        >
          <z.Egg />
        </GlassTile>
        <GlassTile
          tone="neutral"
          {...cell('security')}
          className="min-h-0 min-w-0 overflow-hidden [grid-area:security] compact:h-full compact:flex-[3] compact:basis-0"
        >
          <z.Security />
        </GlassTile>
        <div
          {...cell('hand')}
          className="min-h-0 min-w-0 overflow-hidden [grid-area:hand] compact:h-full compact:flex-[8] compact:basis-0"
        >
          <z.Hand />
        </div>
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
          className={cn(pileCell, '[grid-area:deck] compact:w-[calc(var(--card-w)+0.75rem)]')}
        >
          <z.Deck />
        </GlassTile>
      </BottomRow>
    </div>
  );
  if (!mirrored) return half;
  // Compact landscape (ADR-041): the opponent half is the far side of a table — the full half at
  // its normal card size, tilted back around its bottom edge (`rotateX`, perspective on the
  // wrapper), on its own compositor layer. The wrapper reserves only the projected height; the
  // half keeps its natural layout height inside it. Elsewhere the wrapper is `display: contents`.
  return (
    <div
      data-testid="opp-perspective"
      className="contents compact:relative compact:block compact:h-[var(--opp-projected)] compact:shrink-0 compact:[perspective:var(--opp-perspective)]"
    >
      {half}
    </div>
  );
}
