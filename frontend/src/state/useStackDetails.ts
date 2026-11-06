import type { InheritedSource, LinkedCardsInfo } from '@drasil/shared';
import { useGameStore } from './gameStore';
import { inheritedForCard, linkedForCard } from './inheritedInfo';

/**
 * Live "DIGIVOLUTION CARDS" / "LINKED CARDS" of the game card `uid` for the details panel and
 * dialog (never a card): looked up in the per-stack cache, so the details re-render only when the
 * inspected stack's content changes (human 2026-11-06, divergence #98).
 */
export function useStackDetails(uid: string | null): {
  inherited: readonly InheritedSource[];
  linked: LinkedCardsInfo | null;
} {
  const inherited = useGameStore((s) => inheritedForCard(s.game, s.ctx, uid));
  const linked = useGameStore((s) => linkedForCard(s.game, s.ctx, uid));
  return { inherited, linked };
}
