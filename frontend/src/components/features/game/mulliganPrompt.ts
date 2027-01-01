import { useGameStore } from '../../../state/gameStore';
import { useGameSession } from './useGameRelay';

/**
 * State of the mulligan prompt during boot stage MULLIGAN (shared by the dialog and the hand,
 * which stays hidden while the dialog shows it).
 *
 * Online only: the playground skips the boot stage MULLIGAN (human 2027-01-01, divergence #170).
 * Open until both seats decided (human 2026-11-04; `mulliganDecided` of the room's seat info,
 * server-authoritative, so a reload restores it) or the boot stage moved on; after the own decision
 * it shows "Waiting for opponent…" instead of the buttons. Spectators: never.
 */
export function useMulliganPrompt(): { open: boolean; waiting: boolean } {
  const stage2 = useGameStore((s) => s.bootStage === 2);
  const spectator = useGameSession((s) => s.spectator);
  const mine = useGameSession((s) => s.bottomMulliganDecided);
  const theirs = useGameSession((s) => s.topMulliganDecided);
  const sent = useGameSession((s) => s.mulliganSent);
  if (!stage2 || spectator) return { open: false, waiting: false };
  return { open: !(mine && theirs), waiting: mine || sent };
}
