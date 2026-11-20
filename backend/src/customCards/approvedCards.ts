import type { Card } from '@drasil/shared';
import { customCardOf } from './customCardDto';
import { listApprovedCustomCards } from './customCardStore';

/*
 * The approved custom cards in memory (ADR-091): `GET /api/custom-cards/approved` serves them and
 * the backend card index merges them (deck statistics / formats, the game rooms' card lookup —
 * the same set the clients merge, so server and client reducers resolve alike). Reloaded after
 * every change of an approved card (approve, revoke, delete, an edit of an approved card) and
 * once at boot; a failed load keeps the previous set and is retried on the next read.
 */

let cards: readonly Card[] = [];
let loaded = false;
let version = 0;
let loading: Promise<void> | null = null;

/** The current set (empty before the first successful load). */
export const getApprovedCustomCards = (): readonly Card[] => cards;

/** Bumped by every reload: the card index rebuilds when it changes. */
export const approvedCustomCardsVersion = () => version;

/** Replaces the set (tests; the reload). */
export function setApprovedCustomCards(next: readonly Card[]) {
  cards = next;
  loaded = true;
  version++;
}

/** Loads the approved cards from the database. Never throws (logs and keeps the old set). */
export function reloadApprovedCustomCards(): Promise<void> {
  // A reload while one runs waits for it, then runs once more (the change may be newer).
  const run = async () => {
    try {
      const rows = await listApprovedCustomCards();
      setApprovedCustomCards(rows.map(customCardOf));
    } catch (error) {
      console.error('custom cards: loading the approved cards failed', error);
    }
  };
  const next = (loading ?? Promise.resolve()).then(run);
  loading = next;
  void next.finally(() => {
    if (loading === next) loading = null;
  });
  return next;
}

/** The set, loaded first when no load has succeeded yet. */
export async function approvedCustomCards(): Promise<readonly Card[]> {
  if (!loaded) await reloadApprovedCustomCards();
  return cards;
}

/** Tests: back to "never loaded". */
export function resetApprovedCustomCards() {
  cards = [];
  loaded = false;
  version++;
}
