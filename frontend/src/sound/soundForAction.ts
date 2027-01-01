import {
  findCard,
  findStack,
  memoryOf,
  type Action,
  type GameState,
  type MoveTarget,
  type Seat,
} from '@drasil/shared';
import type { SoundId } from './sounds';

/**
 * Which sound an applied action plays for the viewer (`prev` → `next` is the applied change), or
 * null. Pure; the game relay hook calls it for every applied action, the only place game sounds
 * come from.
 *
 * Own actions play what the legacy click / drop handler played locally. Opponent actions play
 * what the legacy client heard from the other side: the `sendSfx` names the old receiver had a
 * case for (draw, reveal, security reveal, place → `opponent-place-card`, now `place-card` per divergence #89, trash, shuffle, next
 * phase, pass turn, button click, unsuspend-card), plus tilts (suspend / unsuspend) and the attack /
 * effect arrows. Opponent modifier changes, effect highlights, attack-phase steps, "unsuspend
 * all", drops to hand / deck / egg deck were silent on the other side.
 *
 * Human rules (2026-10-29), for every route to the result: a security card revealed (to the reveal
 * area; a flip in security stays silent, human 2026-11-11) → security-reveal; anything into a trash → trash-card;
 * suspend / unsuspend (also unsuspend all) → suspend / unsuspend; any modifier change →
 * modify-card; anything into a hand except the `draw` action → card-to-hand; any memory change
 * → memory-minus, for both seats, whichever way it goes (human 2026-12-25; before: memory-plus
 * when the viewer's own memory went up).
 */
export function soundForAction(
  prev: GameState,
  action: Action,
  next: GameState,
  viewer: Seat,
): SoundId | null {
  // Rejected or no-op: nothing happened, nothing to hear.
  if (next === prev) return null;
  const own = action.seat === viewer;

  switch (action.type) {
    // ---- boot: the start burst is silenced by the relay hook; these matter for later rooms.
    case 'dealStartingHand':
    case 'mulligan':
      // Legacy `distributeCards` played the draw sound on the local client only.
      return own ? 'draw-card' : null;
    case 'setStartingPlayer':
      return 'coin-flip';
    case 'setup':
    case 'dealSecurity':
    case 'setBootStage':
      return null;

    // ---- piles
    case 'draw':
      return 'draw-card';
    case 'hatch':
      // Legacy egg click: draw sound locally, "place card" sent to the opponent.
      return own ? 'draw-card' : 'place-card';
    case 'shuffle':
      return 'shuffle-deck';
    case 'revealFromDeck':
      return 'reveal-card';
    case 'deckTopToTrash':
      return 'trash-card';
    case 'deckTopToSecurity':
      // Legacy deck → security played (and sent) the unsuspend sound.
      return 'unsuspend';
    case 'securityTopToReveal':
      return 'security-reveal';

    // ---- cards and stacks
    case 'moveCard':
    case 'detachLinked': {
      const from = findCard(prev.players[action.seat], action.uid)?.zone ?? null;
      return moveSound(from, action.to, own);
    }
    case 'moveCards': {
      // Choose mode (ADR-052): one sound for the whole batch, the one its first card would play.
      const first = action.uids[0];
      const from = first ? (findCard(prev.players[action.seat], first)?.zone ?? null) : null;
      return moveSound(from, action.to, own);
    }
    case 'moveStack': {
      const from = findStack(prev.players[action.seat], action.stackId)?.zone ?? null;
      return moveSound(from, action.to, own);
    }
    case 'attachLinked':
      return 'place-card';
    case 'toggleSuspend': {
      const stack = findStack(next.players[action.seat], action.stackId)?.stack;
      if (!stack) return null;
      return stack.suspended ? 'suspend' : 'unsuspend';
    }
    case 'unsuspendAll':
      return own ? 'unsuspend' : null;
    case 'setModifiers':
    case 'clearModifiers':
    // Battle-area "Set Modifiers" (divergence #78): one modify-card sound for the whole batch.
    case 'modifyBattleArea':
    case 'clearBattleAreaModifiers':
      return own ? 'modify-card' : null;
    case 'createToken':
      return 'place-card';
    case 'flip':
    case 'flipCards':
      // Silent, also a security card turned face up (human 2026-11-11, replaces rule 1's flip part):
      // only a move of a security card to the reveal area is a security reveal.
      return null;
    case 'training':
      return null;

    // ---- shared gauges
    case 'setMemory':
      // Human 2026-12-25: always the "losing memory" sound, whether the viewer gains or loses
      // (before, human 2026-10-29: memory-plus for a gain from the viewer's side). Only
      // `setMemory` changes memory; phase / pass actions never do, so they keep their own sounds.
      return memoryOf(next, viewer) !== memoryOf(prev, viewer) ? 'memory-minus' : null;
    case 'nextPhase':
      return prev.phase === 'MAIN' ? 'pass-turn' : 'next-phase';
    // PASS TURN (#126): always a turn handover.
    case 'passTurn':
    // … and so is a turn claimed from an inactive seat (ADR-067 revision).
    case 'claimTurn':
      return 'pass-turn';
    case 'setAttackPhase':
      return own ? 'next-attack-phase' : null;

    // ---- indicators and highlights
    case 'addIndicator':
      return action.kind === 'attack' ? 'attack' : 'effect-attack';
    case 'addHighlight':
      // "Target Card" (dialogs only, divergence #77): the legacy `effect-target` sound, both seats.
      if (action.kind === 'target') return 'effect-target';
      return own ? 'activate-effect' : null;
    case 'clearIndicator':
    case 'clearIndicators':
    case 'clearHighlight':
      return null;

    // ---- game end and rematch (human 2026-11-07, ADR-063)
    case 'finishingBlow':
    case 'objectFinishingBlow':
    case 'admitDefeat':
    case 'surrender':
    case 'forfeit':
      return null;
    case 'resetGame':
      // Once per client on the live restart (direct start and rock-paper-scissors path alike).
      return 'rematch';
  }
}

type Zone = NonNullable<ReturnType<typeof findCard>>['zone'];

/** Legacy drop / menu sounds by target (and source, for the menu "Security → Hand"). */
function moveSound(from: Zone | null, to: MoveTarget, own: boolean): SoundId | null {
  if (to.kind !== 'pile') return 'place-card';
  switch (to.zone) {
    case 'trash':
      return 'trash-card';
    case 'hand':
      // Rule 5 (human 2026-10-29): every move into a hand is card-to-hand (only the `draw` action
      // draws). The opponent hears it where legacy sent a sound: from security / deck.
      return own || from === 'security' || from === 'deck' ? 'card-to-hand' : null;
    case 'deck':
    case 'eggDeck':
      return own ? 'place-card' : null;
    case 'security':
      // Legacy security drop opened the send buttons; sending played nothing.
      return null;
    case 'reveal':
      // Rule 1 (human 2026-10-29): a security card into the reveal area is a security reveal.
      if (from === 'security') return 'security-reveal';
      return 'place-card';
  }
}
