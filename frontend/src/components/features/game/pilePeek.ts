import { PEEK_PILES, peekEnds, type PeekPile } from '@drasil/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useGameStore } from '../../../state/gameStore';
import { sendPilePeek, useGameSession } from './useGameRelay';

export type { PeekPile };

/**
 * "Look at top card" on the own deck / egg deck (human 2026-11-11, divergence #120): this
 * client's look, shown face up at once (no round trip). Each pile holds the uid of the top card it
 * was opened on (deck and egg deck independently), or null. Online the room is told
 * (`GAME_PILE_PEEK`, human 2026-11-12, divergence #125, ADR-085), so the other seat and
 * spectators see the look face down; the room never passes the card on.
 */
type PilePeek = Record<PeekPile, string | null>;

const CLOSED: PilePeek = { deck: null, eggDeck: null };

export const usePilePeek = create<PilePeek>()(() => CLOSED);

export const pilePeek = {
  /** Opens on the pile's current top card, or closes it again ("Stop looking"). */
  toggle(pile: PeekPile) {
    if (usePilePeek.getState()[pile]) return pilePeek.stop(pile);
    const top = useGameStore.getState()[pile][0];
    if (!top) return;
    usePilePeek.setState({ [pile]: top.uid });
    sendPilePeek({ pile, open: true, uid: top.uid });
  },
  /** "Stop looking" at one pile (also a drop of the raised card back onto its pile). */
  stop(pile: PeekPile) {
    if (!usePilePeek.getState()[pile]) return;
    usePilePeek.setState({ [pile]: null });
    sendPilePeek({ pile, open: false });
  },
  close: () => usePilePeek.setState(CLOSED),
  /** Non-React read (hover bridge, drag preview): is `uid` a peeked top card? */
  isPeeked: (uid: string) => {
    const s = usePilePeek.getState();
    return s.deck === uid || s.eggDeck === uid;
  },
};

/**
 * Mounted by the board: closes a look when its pile changes (`peekEnds`: another top card — the
 * peeked card dragged away, a draw, a hatch … — or a reorder) or the game ends (`result`), and
 * both when the board unmounts (session end, leaving the game). The room derives the same end
 * itself, so nothing is sent for these. Online, a look the room still holds for the own seat while
 * this client has none (a reload) is closed in the room.
 */
export function usePilePeekGuard() {
  useEffect(() => {
    const unsubscribe = useGameStore.subscribe((s, prev) => {
      const open = usePilePeek.getState();
      if (!open.deck && !open.eggDeck) return;
      if (s.result) return pilePeek.close();
      const patch: Partial<PilePeek> = {};
      for (const pile of PEEK_PILES) {
        const uid = open[pile];
        if (uid && s[pile] !== prev[pile] && peekEnds(uid, prev[pile], s[pile])) patch[pile] = null;
      }
      if (Object.keys(patch).length > 0) usePilePeek.setState(patch);
    });
    const unsubscribeRoom = useGameSession.subscribe((s, prev) => {
      if (s.pilePeeks === prev.pilePeeks || !s.pilePeeks || s.spectator) return;
      const own = s.pilePeeks.seats[useGameStore.getState().seat];
      const open = usePilePeek.getState();
      for (const pile of PEEK_PILES)
        if (own[pile] && !open[pile]) sendPilePeek({ pile, open: false });
    });
    return () => {
      unsubscribe();
      unsubscribeRoom();
      pilePeek.close();
    };
  }, []);
}
