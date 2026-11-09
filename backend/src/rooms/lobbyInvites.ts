/*
 * Pending custom-room invites (ADR-078), process memory like the rooms (one backend instance).
 * The presence room creates them (after its checks) and pushes each user's list to their own
 * connections whenever it changes; the game room consumes them on join and drops a lobby's
 * invites when it starts or closes. Expiry: the presence room's clock removes an invite after
 * `LOBBY_INVITE_TTL_MS`; reads also skip expired ones.
 */
import { randomUUID } from 'node:crypto';
import type { LobbyInvite } from '@drasil/shared';

interface StoredInvite extends LobbyInvite {
  toUserId: string;
}

const invites = new Map<string, StoredInvite>();
const listeners = new Set<(userId: string) => void>();

/** The wall clock of invite expiry (tests move it). */
export const inviteClock = { now: () => Date.now() };

function emit(userId: string) {
  for (const listener of listeners) {
    try {
      listener(userId);
    } catch (error) {
      console.error('lobby invite listener failed', error);
    }
  }
}

const live = (invite: StoredInvite) => invite.expiresAt > inviteClock.now();

/**
 * Stores an invite of `toUserId` (an older one into the same room is replaced) and tells the
 * listeners. Returns it.
 */
export function addInvite(toUserId: string, invite: Omit<LobbyInvite, 'id'>): LobbyInvite {
  for (const [id, old] of invites) {
    if (old.toUserId === toUserId && old.gameId === invite.gameId) invites.delete(id);
  }
  const stored: StoredInvite = { ...invite, id: randomUUID(), toUserId };
  invites.set(stored.id, stored);
  emit(toUserId);
  const { toUserId: _to, ...out } = stored;
  return out;
}

/** `userId`'s pending invites, oldest first. */
export function invitesFor(userId: string): LobbyInvite[] {
  return [...invites.values()]
    .filter((i) => i.toUserId === userId && live(i))
    .map(({ toUserId: _to, ...invite }) => invite);
}

/** `userId` holds a live invite into `gameId`. */
export function hasInvite(gameId: string, userId: string): boolean {
  return [...invites.values()].some((i) => i.gameId === gameId && i.toUserId === userId && live(i));
}

/** `userId` entered `gameId`: their invites into it are used up. */
export function consumeInvites(gameId: string, userId: string) {
  let changed = false;
  for (const [id, invite] of invites) {
    if (invite.gameId === gameId && invite.toUserId === userId) {
      invites.delete(id);
      changed = true;
    }
  }
  if (changed) emit(userId);
}

/** The invited user declines; false when it is not theirs (or gone). */
export function declineInvite(inviteId: string, userId: string): boolean {
  const invite = invites.get(inviteId);
  if (!invite || invite.toUserId !== userId) return false;
  invites.delete(inviteId);
  emit(userId);
  return true;
}

/** The lobby started or closed: every invite into it is gone. */
export function dropInvitesForGame(gameId: string) {
  const affected = new Set<string>();
  for (const [id, invite] of invites) {
    if (invite.gameId === gameId) {
      invites.delete(id);
      affected.add(invite.toUserId);
    }
  }
  for (const userId of affected) emit(userId);
}

/** Expiry timer: removes the invite when it is still there. */
export function expireInvite(inviteId: string) {
  const invite = invites.get(inviteId);
  if (!invite) return;
  invites.delete(inviteId);
  emit(invite.toUserId);
}

/** Subscribes to changes of a user's invites; returns the unsubscribe function. */
export function onInvitesChange(listener: (userId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Tests: forget everything. */
export function clearInvites() {
  invites.clear();
}
