import { useGameStore } from '../../../state/gameStore';
import { useGameSession } from './useGameRelay';

/**
 * State of the mulligan prompt during boot stage MULLIGAN (shared by the dialog and the hand,
 * which stays hidden while the dialog shows it).
 *
 * - Local (`/playground`): open for the whole boot stage MULLIGAN (the solo relay starts the game right
 *   after the own decision). The security stack is already dealt then (divergence #124), so it
 *   no longer marks the decision.
 * - Online (human 2026-11-04): open until both seats decided (`mulliganDecided` of the room's
 *   seat info, server-authoritative, so a reload restores it) or the boot stage moved on; after
 *   the own decision it shows "Waiting for opponent…" instead of the buttons. Spectators: never.
 */
export function useMulliganPrompt(): { open: boolean; waiting: boolean } {
  const stage2 = useGameStore((s) => s.bootStage === 2);
  const mode = useGameSession((s) => s.mode);
  const spectator = useGameSession((s) => s.spectator);
  const mine = useGameSession((s) => s.bottomMulliganDecided);
  const theirs = useGameSession((s) => s.topMulliganDecided);
  const sent = useGameSession((s) => s.mulliganSent);
  if (!stage2 || spectator) return { open: false, waiting: false };
  if (mode === 'local') return { open: true, waiting: false };
  return { open: !(mine && theirs), waiting: mine || sent };
}
