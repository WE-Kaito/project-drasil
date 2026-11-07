import { useGameStore } from '../../../../state/gameStore';
import { useGameSession } from '../useGameRelay';

/**
 * Online rematch state for the Rematch buttons (ADR-063), all primitives: offered to seated
 * players once the board shows (after rock-paper-scissors); disabled while the opponent's seat is
 * disconnected or gone. `votes`: how many seats voted, `voted`: the own vote.
 */
export function useOnlineRematch() {
  const offered = useGameSession(
    (s) => s.mode === 'online' && s.status === 'playing' && !s.spectator && s.rpsDone,
  );
  const opponentHere = useGameSession((s) => s.topConnected);
  const votes = useGameSession((s) => Number(s.rematchVotes[0]) + Number(s.rematchVotes[1]));
  const voted = useGameSession((s) => s.rematchVotes[s.bottomSeat]);
  return { offered, disabled: !opponentHere, votes, voted };
}

/** Surrender is offered to a seated player while the game runs (boot stage 3, no result). */
export function useSurrenderOffered() {
  const seated = useGameSession((s) => s.status === 'playing' && !s.spectator);
  const running = useGameStore((s) => s.bootStage === 3 && s.result === null);
  return seated && running;
}
