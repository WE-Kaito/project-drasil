import { randomUUID } from 'node:crypto';
import type { QuickPlayFormat } from '@drasil/shared';
import type { QuickPlayDeck } from './quickPlayDecks';

/** One matched player as the game room needs it. */
export interface GameSetupPlayer {
  userId: string;
  displayName: string;
  avatarId: string;
  /** `GameSeatInfo.discordAvatarUrl` as it was when the player queued (ADR-065). */
  discordAvatarUrl: string | null;
  /** The server-loaded lobby deck; null in a Starter game (decks are picked in the room, ADR-066). */
  deck: QuickPlayDeck | null;
}

/** Everything a new game room is created from (ADR-060). Player order is queue order. */
export interface GameSetup {
  format: QuickPlayFormat;
  players: [GameSetupPlayer, GameSetupPlayer];
}

/**
 * Setups handed from the queue to a game room it is about to create, keyed by an unguessable
 * id. The room takes (and removes) its setup in `onCreate`; a client calling `create('game')`
 * itself has no id and is refused, so nobody can open a game with forged seats or decks. In
 * memory: queue and game rooms run in the same process (single Railway instance, ADR-060).
 */
const pending = new Map<string, GameSetup>();

export function registerGameSetup(setup: GameSetup): string {
  const id = randomUUID();
  pending.set(id, setup);
  return id;
}

/** The setup behind `id`, removed from the registry; null when unknown. */
export function takeGameSetup(id: unknown): GameSetup | null {
  if (typeof id !== 'string') return null;
  const setup = pending.get(id) ?? null;
  pending.delete(id);
  return setup;
}
