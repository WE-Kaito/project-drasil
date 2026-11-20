import { randomUUID } from 'node:crypto';
import type { LobbyFormat, LobbyVisibility } from '@drasil/shared';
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
  /** The queue's format; the game runs like a custom room of this format (ADR-080). */
  format: LobbyFormat;
  players: [GameSetupPlayer, GameSetupPlayer];
}

/**
 * A custom room (ADR-078), created by `POST /api/lobbies`: it opens with the lobby stage; the
 * players and their decks are settled there before the leader starts.
 */
export interface LobbySetup {
  lobby: {
    leaderId: string;
    leaderName: string;
    format: LobbyFormat;
    visibility: LobbyVisibility;
    /** Normalized title; null: `defaultLobbyTitle`. */
    title: string | null;
    spectatorsAllowed: boolean;
    /** Decks with custom cards may be played (ADR-091). */
    customCardsAllowed: boolean;
    /** Null: no password. Kept in the room only, never sent to a client. */
    password: string | null;
  };
}

export type RoomSetup = GameSetup | LobbySetup;

export const isLobbySetup = (setup: RoomSetup): setup is LobbySetup => 'lobby' in setup;

/**
 * Setups handed from the queue (or `POST /api/lobbies`, ADR-078) to a game room it is about to
 * create, keyed by an unguessable id. The room takes (and removes) its setup in `onCreate`; a client calling `create('game')`
 * itself has no id and is refused, so nobody can open a game with forged seats or decks. In
 * memory: queue and game rooms run in the same process (single Railway instance, ADR-060).
 */
const pending = new Map<string, RoomSetup>();

export function registerGameSetup(setup: RoomSetup): string {
  const id = randomUUID();
  pending.set(id, setup);
  return id;
}

/** The setup behind `id`, removed from the registry; null when unknown. */
export function takeGameSetup(id: unknown): RoomSetup | null {
  if (typeof id !== 'string') return null;
  const setup = pending.get(id) ?? null;
  pending.delete(id);
  return setup;
}
