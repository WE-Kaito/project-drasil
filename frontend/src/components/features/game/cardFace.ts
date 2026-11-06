import {
  canPlaceInPile,
  resolveGameCard,
  type Card,
  type CardInstance,
  type PileZone,
  type PlayerState,
} from '@drasil/shared';
import { CARD_BACK_URL, eggSleeveUrl, sleeveUrl } from '../../../data/sleeves';
import { useGameStore } from '../../../state/gameStore';
import { useGameSession } from './useGameRelay';

export interface CardFace {
  card: Card | undefined;
  src: string;
  back: string;
  name: string;
}

/** Face image, sleeve and name of a card instance (sleeves of the session deck; eggs use the egg sleeve). */
export function useCardFace(): (c: CardInstance) => CardFace {
  const ctx = useGameStore((s) => s.ctx);
  const main = useGameSession((s) => s.mainSleeveId);
  const egg = useGameSession((s) => s.eggSleeveId);
  return (c) => {
    const card = ctx ? resolveGameCard(ctx, c.cardId) : undefined;
    return {
      card,
      src: card?.imgUrl ?? CARD_BACK_URL,
      back: card?.cardType === 'Digi-Egg' ? eggSleeveUrl(egg) : sleeveUrl(main),
      name: card?.name ?? c.cardId,
    };
  };
}

/** Non-React face of a card instance (drag preview clones, built outside render). */
export function faceOf(c: CardInstance): CardFace {
  const ctx = useGameStore.getState().ctx;
  const { mainSleeveId, eggSleeveId } = useGameSession.getState();
  const card = ctx ? resolveGameCard(ctx, c.cardId) : undefined;
  return {
    card,
    src: card?.imgUrl ?? CARD_BACK_URL,
    back: card?.cardType === 'Digi-Egg' ? eggSleeveUrl(eggSleeveId) : sleeveUrl(mainSleeveId),
    name: card?.name ?? c.cardId,
  };
}

/** Non-React lookup of a local card instance by uid (menus, drop handling, hover bridge). */
export function localCard(uid: string): { card: CardInstance; zone: string } | null {
  const { game, seat } = useGameStore.getState();
  return findIn(game.players[seat], uid);
}

/**
 * Non-React lookup of a card instance of either seat (hover bridge, human 2026-11-05: opponent
 * cards are inspectable too); `own` = the viewer's seat.
 */
export function anyCard(uid: string): { card: CardInstance; zone: string; own: boolean } | null {
  const { game, seat } = useGameStore.getState();
  const mine = findIn(game.players[seat], uid);
  if (mine) return { ...mine, own: true };
  const theirs = findIn(game.players[seat === 0 ? 1 : 0], uid);
  return theirs ? { ...theirs, own: false } : null;
}

function findIn(p: PlayerState, uid: string): { card: CardInstance; zone: string } | null {
  for (const zone of ['hand', 'deck', 'eggDeck', 'security', 'trash', 'reveal'] as const) {
    const card = p[zone].find((c) => c.uid === uid);
    if (card) return { card, zone };
  }
  for (const s of p.breedingArea ? [...p.battleArea, p.breedingArea] : p.battleArea) {
    const card = s.cards.find((c) => c.uid === uid) ?? s.linked.find((c) => c.uid === uid);
    if (card) return { card, zone: s === p.breedingArea ? 'breedingArea' : 'battleArea' };
  }
  return null;
}

/** Catalog card of a local uid. */
export function catalogCard(uid: string): Card | undefined {
  const found = localCard(uid);
  const ctx = useGameStore.getState().ctx;
  return found && ctx ? resolveGameCard(ctx, found.card.cardId) : undefined;
}

/**
 * Pile type guard (divergence #95) for own cards by uid: Digi-Eggs never into the deck, nothing
 * but eggs into the egg deck; a group fits only when every card fits. Uids that are not own cards
 * and a missing catalog never block (the guard is UI only; the reducer accepts every move).
 */
export function fitsPile(uids: readonly string[], zone: PileZone): boolean {
  const ctx = useGameStore.getState().ctx;
  if (!ctx) return true;
  const ids = uids.flatMap((uid) => {
    const found = localCard(uid);
    return found ? [found.card.cardId] : [];
  });
  return canPlaceInPile(ctx, ids, zone);
}
