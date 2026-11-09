import type { Client } from '@colyseus/core';
import {
  LOBBY_INVITE,
  LOBBY_INVITES,
  LOBBY_INVITE_TTL_MS,
  lobbyInviteDecision,
  type LobbyInviteResult,
  type LobbyInvitesMessage,
} from '@drasil/shared';
import { loadRelation } from '../friends/friendStore';
import { isInGame } from './inGame';
import {
  addInvite,
  declineInvite,
  expireInvite,
  invitesFor,
  inviteClock,
  onInvitesChange,
} from './lobbyInvites';
import { getLobby } from './lobbyRegistry';
import type { RoomAuth } from './roomAuth';

export interface LobbyInviteRelayDeps {
  /** Open presence connections of `userId`. */
  clientsOf(userId: string): Client[];
  isOnline(userId: string): boolean;
  /** The presence room's clock (expiry timers). */
  schedule(ms: number, run: () => void): void;
}

/**
 * Custom-room invites through the presence room (ADR-078). `LOBBY_INVITE { gameId, userId }`
 * from a lobby member goes out after `lobbyInviteDecision` (member of an open lobby, target
 * online, not seated in a running game, not already in, accepted friends, no block either way);
 * the sender's connection gets `LobbyInviteResult`. Each user's pending invites
 * (`LOBBY_INVITES`) go to their own connections on join and on every change (new, consumed by
 * joining, declined, expired after `LOBBY_INVITE_TTL_MS`, the lobby started or closed). Never a
 * broadcast.
 */
export class LobbyInviteRelay {
  /** Invite lifetime (ms); tests shorten it. */
  static ttlMs = LOBBY_INVITE_TTL_MS;
  private readonly stop: () => void;

  constructor(private readonly deps: LobbyInviteRelayDeps) {
    this.stop = onInvitesChange((userId) => this.push(userId));
  }

  dispose() {
    this.stop();
  }

  /** A new connection of `userId`: their pending invites. */
  join(client: Client, userId: string) {
    const message: LobbyInvitesMessage = { invites: invitesFor(userId) };
    client.send(LOBBY_INVITES, message);
  }

  /** A member invites a friend. Never throws: failures answer `unavailable`. */
  async invite(client: Client, from: RoomAuth, payload: unknown) {
    const { gameId, userId } =
      typeof payload === 'object' && payload !== null
        ? (payload as { gameId?: unknown; userId?: unknown })
        : {};
    if (typeof gameId !== 'string' || typeof userId !== 'string') {
      this.answer(client, {
        userId: typeof userId === 'string' ? userId : '',
        error: 'bad_request',
      });
      return;
    }
    const lobbyOf = () => {
      const entry = getLobby(gameId);
      return entry ? { started: entry.started, participantIds: entry.participantIds } : null;
    };
    const check = {
      inviterId: from.userId,
      targetId: userId,
      lobby: lobbyOf(),
      targetOnline: this.deps.isOnline(userId),
      targetInGame: isInGame(userId),
      relation: null as { friends: boolean; blocked: boolean } | null,
    };
    // The cheap checks first; the relation only when they pass.
    const early = lobbyInviteDecision(check);
    if (early !== 'unavailable') {
      this.answer(client, { userId, error: early });
      return;
    }
    try {
      const relation = await loadRelation(from.userId, userId);
      check.relation = {
        friends: relation.friendship?.status === 'accepted',
        blocked: relation.iBlocked || relation.blockedMe,
      };
    } catch (error) {
      console.error('lobby invite: loading the relation failed', error);
      this.answer(client, { userId, error: 'unavailable' });
      return;
    }
    // Everything else may have changed while the relation loaded.
    check.lobby = lobbyOf();
    check.targetOnline = this.deps.isOnline(userId);
    check.targetInGame = isInGame(userId);
    const error = lobbyInviteDecision(check);
    if (error === null) {
      const entry = getLobby(gameId)!;
      const invite = addInvite(userId, {
        gameId,
        title: entry.listing.title,
        format: entry.listing.format,
        fromUserId: from.userId,
        fromName: from.displayName,
        fromAvatarId: from.avatarId,
        fromDiscordAvatarUrl: from.discordAvatarUrl,
        expiresAt: inviteClock.now() + LobbyInviteRelay.ttlMs,
      });
      this.deps.schedule(LobbyInviteRelay.ttlMs, () => expireInvite(invite.id));
    }
    this.answer(client, { userId, error });
  }

  /** The invited user declines one of their invites. */
  decline(userId: string, payload: unknown) {
    const inviteId =
      typeof payload === 'object' && payload !== null
        ? (payload as { inviteId?: unknown }).inviteId
        : undefined;
    if (typeof inviteId === 'string') declineInvite(inviteId, userId);
  }

  private answer(client: Client, result: LobbyInviteResult) {
    client.send(LOBBY_INVITE, result);
  }

  private push(userId: string) {
    const message: LobbyInvitesMessage = { invites: invitesFor(userId) };
    for (const client of this.deps.clientsOf(userId)) client.send(LOBBY_INVITES, message);
  }
}
