import type { RpsChoice } from '../types/gameRoom';
import type { Seat } from '../types/state';

/** What each move beats: scissors cut paper, stone blunts scissors, paper wraps stone. */
const BEATS: Record<RpsChoice, RpsChoice> = {
  scissors: 'paper',
  stone: 'scissors',
  paper: 'stone',
};

/**
 * The winning seat of one rock-paper-scissors round (ADR-061; the winner starts the game), or
 * null for a tie. `seat0` / `seat1` are the moves of seat 0 and seat 1.
 */
export function rpsWinner(seat0: RpsChoice, seat1: RpsChoice): Seat | null {
  if (seat0 === seat1) return null;
  return BEATS[seat0] === seat1 ? 0 : 1;
}
