import { useGameStore } from '../../../../state/gameStore';
import { useGameSession } from '../useGameRelay';
import { HalfSideContext } from './halfSide';
import { OpponentReveal } from './OpponentZones';
import { RevealCards } from './Piles';

/**
 * Revealed cards as in the old app (human 2026-10-25, divergence #59): centred side by side over
 * the middle of the board (on desktop over the control row between the halves). Not a zone: no
 * tile, no drop target, and only mounted while a seat has revealed cards (only one seat can reveal
 * at a time; the reducer blocks the other). The overlay itself lets every pointer through; only the
 * cards take them (own cards drag out and keep their menu, the opponent's are read-only).
 * Outside compact the left padding grows like the memory bar's (`--mem-shift-max`, game.css: up to
 * the difference of the board's side columns, only from room the bar does not need; human
 * 2027-01-01, before a fixed padding from 1600 px wide), so the cards centre on the memory bar's
 * axis. `2.5rem` = the control row's own padding, which the bar's share is measured inside.
 */
export function RevealOverlay() {
  const mine = useGameStore((s) => s.reveal.length > 0);
  const theirs = useGameStore((s) => s.game.players[s.seat === 0 ? 1 : 0].reveal.length > 0);
  // Spectators (ADR-081): the bottom seat's reveal is read-only too.
  const spectator = useGameSession((s) => s.spectator);
  if (!mine && !theirs) return null;
  return (
    <div
      role="region"
      aria-label="Revealed cards"
      data-testid={mine ? 'reveal' : 'opp-reveal'}
      className="pointer-events-none absolute inset-x-0 top-1/2 z-40 flex -translate-y-1/2 justify-center px-2 pl-[calc(0.5rem+clamp(0px,calc(100%-2.5rem-var(--mem-full)),var(--mem-shift-max)))] compact:pl-2"
    >
      <div className="flex max-w-full min-w-0 flex-nowrap items-center">
        {mine && spectator ? (
          <HalfSideContext value="bottom">
            <OpponentReveal />
          </HalfSideContext>
        ) : mine ? (
          <RevealCards />
        ) : (
          <OpponentReveal />
        )}
      </div>
    </div>
  );
}
