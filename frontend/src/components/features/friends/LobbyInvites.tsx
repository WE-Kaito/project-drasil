import {
  type FriendUser,
  isLobbyFormat,
  LOBBY_INVITE_ERROR_TEXT,
  lobbyFormatLabel,
} from '@drasil/shared';
import { faCheck, faEnvelope, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { declineLobbyInvite } from '../../../colyseus/adapter';
import { useLobbyInviteStore } from '../../../state/lobbyInviteStore';
import { IconButton } from '../../atoms/IconButton';
import { FriendAvatar } from './FriendAvatar';
import { inviteFriend } from './inviteFlow';

const IN_GAME = 'Not available during a game';

/**
 * A friend's Invite button (ADR-078): active while they are online and not in a game and I am
 * not seated in a running game; it invites them into my current lobby or a new private room.
 */
export function InviteButton({
  user,
  meId,
  online,
  selfInGame,
  onInvited,
}: {
  user: FriendUser;
  meId: string | null;
  online: boolean;
  selfInGame: boolean;
  /** After the invite went out / the new room opens (the panel closes). */
  onInvited?: () => void;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const hint = selfInGame ? IN_GAME : online ? 'Invite to a room' : 'Offline';
  const available = online && !selfInGame && meId !== null;
  return (
    <IconButton
      aria-label={`Invite ${user.displayName}`}
      title={hint}
      unavailable={!available || busy}
      onClick={() => {
        if (!meId) return;
        setBusy(true);
        void inviteFriend(user.id, meId, (path) => {
          onInvited?.();
          void navigate(path);
        }).finally(() => setBusy(false));
      }}
    >
      <FontAwesomeIcon icon={faEnvelope} />
    </IconButton>
  );
}

/** The answer to my latest invite (sent / why not), named after the friend. */
export function InviteStatus({ friends }: { friends: readonly FriendUser[] }) {
  const result = useLobbyInviteStore((s) => s.result);
  // A fresh panel starts without an old answer.
  useEffect(() => useLobbyInviteStore.getState().setResult(null), []);
  if (!result) return null;
  const name = friends.find((f) => f.id === result.userId)?.displayName ?? 'Your friend';
  return (
    <p
      role="status"
      data-testid="invite-status"
      data-tone={result.error ? 'error' : 'ok'}
      className="px-1.5 pb-1 text-xs data-[tone=error]:text-rose-300 data-[tone=ok]:text-emerald-300"
    >
      {result.error ? LOBBY_INVITE_ERROR_TEXT[result.error] : `Invite sent to ${name}.`}
    </p>
  );
}

const formatLabel = (format: string) => (isLobbyFormat(format) ? lobbyFormatLabel(format) : format);

/**
 * My pending custom-room invites (ADR-078) at the top of the friends panel: who invited me, the
 * room and its format; Accept opens the room (a player seat if one is free, else watching),
 * Decline drops it.
 */
export function LobbyInvitesSection({ onAccept }: { onAccept?: () => void }) {
  const invites = useLobbyInviteStore((s) => s.invites);
  const navigate = useNavigate();
  if (invites.length === 0) return null;
  return (
    <section aria-label="Invites" data-testid="lobby-invites">
      <h3 className="px-1.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-sky-200/80 uppercase select-none">
        Invites
      </h3>
      <ul className="flex flex-col">
        {invites.map((invite) => {
          const from: FriendUser = {
            id: invite.fromUserId,
            displayName: invite.fromName,
            avatarId: invite.fromAvatarId,
            discordAvatarUrl: invite.fromDiscordAvatarUrl,
          };
          return (
            <li
              key={invite.id}
              data-testid="lobby-invite"
              data-game-id={invite.gameId}
              className="flex min-h-10 items-center gap-2 rounded-md px-1.5 py-1 hover:bg-white/5"
            >
              <FriendAvatar user={from} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium text-sky-50">{invite.fromName}</span>
                <span className="truncate text-[11px] text-white/55" title={invite.title}>
                  {invite.title} · {formatLabel(invite.format)}
                </span>
              </span>
              <IconButton
                aria-label={`Accept invite from ${invite.fromName}`}
                title="Accept"
                onClick={() => {
                  onAccept?.();
                  void navigate(`/game/${invite.gameId}`);
                }}
                className="text-emerald-300 hover:text-emerald-200"
              >
                <FontAwesomeIcon icon={faCheck} />
              </IconButton>
              <IconButton
                aria-label={`Decline invite from ${invite.fromName}`}
                title="Decline"
                onClick={() => declineLobbyInvite(invite.id)}
                className="text-rose-300 hover:text-rose-200"
              >
                <FontAwesomeIcon icon={faXmark} />
              </IconButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
