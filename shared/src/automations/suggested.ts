/**
 * Phase automations (legacy `nextPhaseTrigger`, PhaseIndicator effect, UnsuspendAll button). They are
 * timed on the client, so the reducer never dispatches them; the adapter asks for a suggestion after
 * each applied action and schedules it. Dispatch it only when `action.seat` is the local seat.
 */
import type { Action } from '../types/actions';
import type { GameState } from '../types/state';
import { anySuspended } from './stacks';
import { findCard } from '../reducers/zones';

/** Legacy delay between the DRAW-phase draw and the automatic phase change. */
export const DRAW_AUTOMATION_DELAY_MS = 920;

/** Delay before dispatching the suggestion that followed `lastAction`. */
export const automationDelayMs = (lastAction: Action): number =>
  lastAction.type === 'draw' ? DRAW_AUTOMATION_DELAY_MS : 0;

/** True when the action took a card or slice out of the seat's breeding stack into another zone. */
function leftBreeding(prev: GameState, action: Action): boolean {
  const breeding = prev.players[action.seat].breedingArea;
  if (!breeding) return false;
  if (action.type === 'moveStack')
    return action.stackId === breeding.id && action.to.kind !== 'breeding';
  if (action.type === 'moveCard' || action.type === 'moveCards') {
    if (
      action.to.kind === 'breeding' ||
      (action.to.kind === 'stack' && action.to.stackId === breeding.id)
    )
      return false;
    const uids = action.type === 'moveCard' ? [action.uid] : action.uids;
    return uids.some((uid) => findCard(prev.players[action.seat], uid)?.zone === 'breedingArea');
  }
  return false;
}

/**
 * The automatic follow-up of `lastAction` (applied: `prev` → `state`), or null:
 * - draw in DRAW on the drawing seat's turn → nextPhase (after 920 ms);
 * - hatch, or moving out of the breeding area, in BREEDING on the seat's turn → nextPhase;
 * - unsuspendAll in UNSUSPEND on the seat's turn → nextPhase (legacy UNSUSPEND ALL button);
 * - a phase change into UNSUSPEND (nextPhase, passTurn #126, or a claimed turn) while the turn seat has nothing
 *   suspended → nextPhase for that seat.
 */
export function suggestedAutomation(
  state: GameState,
  lastAction: Action,
  prev: GameState,
): Action | null {
  if (state === prev) return null;
  const seat = lastAction.seat;
  const myTurn = seat === state.turn;
  const next: Action = { type: 'nextPhase', seat };

  switch (lastAction.type) {
    case 'draw':
      return myTurn && prev.phase === 'DRAW' && state.phase === 'DRAW' ? next : null;
    case 'hatch':
      return myTurn && state.phase === 'BREEDING' ? next : null;
    case 'moveCard':
    case 'moveCards':
    case 'moveStack':
      return myTurn && state.phase === 'BREEDING' && leftBreeding(prev, lastAction) ? next : null;
    case 'unsuspendAll':
      return myTurn && state.phase === 'UNSUSPEND' ? next : null;
    case 'nextPhase':
    case 'passTurn':
    case 'claimTurn':
      return state.phase === 'UNSUSPEND' && !anySuspended(state.players[state.turn])
        ? { type: 'nextPhase', seat: state.turn }
        : null;
    default:
      return null;
  }
}
