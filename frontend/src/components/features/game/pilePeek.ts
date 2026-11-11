import type { CardInstance } from '@drasil/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useGameStore } from '../../../state/gameStore';

/**
 * "Look at top card" on the own deck / egg deck (human 2026-11-11, divergence #120): purely local
 * UI state of this client — no action, no reducer, nothing reaches the relay or the opponent. Each
 * pile holds the uid of the top card it was opened on (deck and egg deck independently), or null.
 */
export type PeekPile = 'deck' | 'eggDeck';

type PilePeek = Record<PeekPile, string | null>;

const CLOSED: PilePeek = { deck: null, eggDeck: null };

export const usePilePeek = create<PilePeek>()(() => CLOSED);

export const pilePeek = {
  /** Opens on the pile's current top card, or closes it again ("Stop looking"). */
  toggle(pile: PeekPile) {
    if (usePilePeek.getState()[pile]) return usePilePeek.setState({ [pile]: null });
    const top = useGameStore.getState()[pile][0];
    if (top) usePilePeek.setState({ [pile]: top.uid });
  },
  close: () => usePilePeek.setState(CLOSED),
  /** Non-React read (hover bridge): is `uid` a peeked top card? */
  isPeeked: (uid: string) => {
    const s = usePilePeek.getState();
    return s.deck === uid || s.eggDeck === uid;
  },
};

/**
 * Did the pile change in a way that ends a look: another top card (draw, mill, hatch, mulligan,
 * a card moved on top, the pile emptied, a new game) or a reorder of the same cards (a shuffle,
 * even one that happens to leave the top card in place). A card put under the pile keeps it open.
 */
export function peekEnds(
  peeked: string,
  prev: readonly CardInstance[],
  next: readonly CardInstance[],
): boolean {
  if (next[0]?.uid !== peeked) return true;
  return prev.length === next.length && prev.some((c, i) => c.uid !== next[i]!.uid);
}

/**
 * Mounted by the board: closes a look when its pile changes (`peekEnds`) or the game ends
 * (`result`), and both when the board unmounts (session end, leaving the game).
 */
export function usePilePeekGuard() {
  useEffect(() => {
    const unsubscribe = useGameStore.subscribe((s, prev) => {
      const open = usePilePeek.getState();
      if (!open.deck && !open.eggDeck) return;
      if (s.result) return pilePeek.close();
      const patch: Partial<PilePeek> = {};
      for (const pile of ['deck', 'eggDeck'] as const) {
        const uid = open[pile];
        if (uid && s[pile] !== prev[pile] && peekEnds(uid, prev[pile], s[pile])) patch[pile] = null;
      }
      if (Object.keys(patch).length > 0) usePilePeek.setState(patch);
    });
    return () => {
      unsubscribe();
      pilePeek.close();
    };
  }, []);
}
