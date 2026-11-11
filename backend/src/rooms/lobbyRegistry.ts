/*
 * Custom rooms of this process (ADR-078), for the room list, the invite checks and the per-leader
 * limit. Game rooms live in this process's memory (one backend instance, ADR-060), so a
 * process-local registry is enough, like `inGame.ts`: each custom `GameRoom` publishes its entry
 * on every lobby change and removes it on start / dissolve / dispose; `RoomListRoom` listens.
 */
import type { LobbyListEntry, SpectateListEntry } from '@drasil/shared';

export interface LobbyRegistryEntry extends LobbyListEntry {
  leaderId: string;
}

const lobbies = new Map<string, LobbyRegistryEntry>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      console.error('lobby registry listener failed', error);
    }
  }
}

/** Adds or replaces the entry of `entry.listing.gameId`. */
export function publishLobby(entry: LobbyRegistryEntry) {
  lobbies.set(entry.listing.gameId, entry);
  emit();
}

export function removeLobby(gameId: string) {
  if (lobbies.delete(gameId)) emit();
}

export function getLobby(gameId: string): LobbyRegistryEntry | null {
  return lobbies.get(gameId) ?? null;
}

export function allLobbies(): LobbyRegistryEntry[] {
  return [...lobbies.values()];
}

/** Unstarted lobbies `userId` leads (also those they have not entered yet). */
export function lobbiesLedBy(userId: string): number {
  let n = 0;
  for (const entry of lobbies.values()) if (entry.leaderId === userId && !entry.started) n += 1;
  return n;
}

/*
 * Running games (ADR-081) for the Spectate list: every game room publishes its entry once its
 * seats exist (Quick Play at once, custom rooms at the start) and on every change of the listing
 * (spectators, connections), and removes it on dispose. Same listeners as the lobbies.
 */
const games = new Map<string, SpectateListEntry>();

export function publishGame(entry: SpectateListEntry) {
  games.set(entry.listing.gameId, entry);
  emit();
}

export function removeGame(gameId: string) {
  if (games.delete(gameId)) emit();
}

/** The running game `gameId` (its Spectate entry), null once the room is gone. */
export function getGame(gameId: string): SpectateListEntry | null {
  return games.get(gameId) ?? null;
}

export function allGames(): SpectateListEntry[] {
  return [...games.values()];
}

/** Subscribes to any change (lobbies and games); returns the unsubscribe function. */
export function onLobbiesChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
