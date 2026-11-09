import type { FriendUser } from '@drasil/shared';
import {
  faBan,
  faCheck,
  faComment,
  faEye,
  faUserMinus,
  faUserPlus,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type FormEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import {
  friendsErrorText,
  useAcceptFriend,
  useBlockUser,
  useCancelFriendRequest,
  useDeclineFriend,
  useFriends,
  useSendFriendRequest,
  useUnblockUser,
} from '../../../data/friends';
import { DISPLAY_NAME_MAX } from '@drasil/shared';
import { dm, useDmUnread } from '../../../state/dmStore';
import { usePresenceStore } from '../../../state/presenceStore';
import { IconButton } from '../../atoms/IconButton';
import { GlassAccordion } from '../../molecules/GlassAccordion';
import type { ConfirmUserAction } from './ConfirmUserDialog';
import { FriendAvatar } from './FriendAvatar';
import { InviteButton, InviteStatus, LobbyInvitesSection } from './LobbyInvites';
import { useIsInGame, useIsOnline, useMeId } from './useFriendState';

const SOON = 'Coming soon';
const IN_GAME = 'Not available during a game';

/** One user row: avatar + name left, actions right. `dimmed`: offline (avatar and name grey). */
function UserRow({
  user,
  dimmed = false,
  testId,
  children,
}: {
  user: FriendUser;
  dimmed?: boolean;
  testId: string;
  children: ReactNode;
}) {
  return (
    <li
      data-testid={testId}
      data-user-id={user.id}
      data-online={!dimmed}
      className="group flex min-h-10 items-center gap-2 rounded-md px-1.5 py-1 hover:bg-white/5"
    >
      <FriendAvatar
        user={user}
        className="transition-[filter,opacity] group-data-[online=false]:opacity-50 group-data-[online=false]:grayscale"
      />
      <span
        data-testid="friend-name"
        title={user.displayName}
        className="min-w-0 flex-1 truncate text-sm font-medium text-sky-50 group-data-[online=false]:text-white/45"
      >
        {user.displayName}
      </span>
      <span className="flex shrink-0 items-center">{children}</span>
    </li>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="px-1.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-sky-200/80 uppercase select-none">
      {children}
    </h3>
  );
}

/**
 * Private chat (ADR-079): opens the friend's chat window (also for offline friends: the message
 * waits on the server). A dot marks unread messages from them.
 */
function ChatButton({ user, onOpen }: { user: FriendUser; onOpen: () => void }) {
  const unread = useDmUnread(user.id);
  return (
    <IconButton
      aria-label={
        unread > 0
          ? `Chat with ${user.displayName}, ${unread} unread`
          : `Chat with ${user.displayName}`
      }
      title="Chat"
      onClick={() => {
        dm.open(user);
        onOpen();
      }}
      className="relative"
    >
      <FontAwesomeIcon icon={faComment} />
      {unread > 0 && (
        <span
          data-testid="friend-unread-dot"
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 size-2 rounded-full bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.7)] max-sm:top-2 max-sm:right-2"
        />
      )}
    </IconButton>
  );
}

/** A friend: Chat, Invite (Watch while they play) placeholders (part C), Unfriend. */
function FriendRow({
  user,
  selfInGame,
  onUnfriend,
  onChat,
  meId,
  onInvited,
}: {
  user: FriendUser;
  selfInGame: boolean;
  onUnfriend: (user: FriendUser) => void;
  onChat: () => void;
  meId: string | null;
  onInvited?: () => void;
}) {
  const online = useIsOnline(user.id);
  const playing = useIsInGame(user.id);
  // Watching comes later: a placeholder. Invite (ADR-078): online friends not in a game, while I
  // am not seated in a running game.
  return (
    <UserRow user={user} dimmed={!online} testId="friend-row">
      <ChatButton user={user} onOpen={onChat} />
      {playing ? (
        <IconButton
          aria-label={`Watch ${user.displayName}`}
          title={selfInGame ? IN_GAME : SOON}
          unavailable
        >
          <FontAwesomeIcon icon={faEye} />
        </IconButton>
      ) : (
        <InviteButton
          user={user}
          meId={meId}
          online={online}
          selfInGame={selfInGame}
          onInvited={onInvited}
        />
      )}
      <IconButton
        aria-label={`Remove ${user.displayName}`}
        title="Remove friend"
        onClick={() => onUnfriend(user)}
        className="hover:text-rose-300"
      >
        <FontAwesomeIcon icon={faUserMinus} />
      </IconButton>
    </UserRow>
  );
}

type Status = { tone: 'ok' | 'error'; text: string } | null;

/** Name field: Enter / the add button sends a request, the ban button blocks that name. */
function AddFriendForm() {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<Status>(null);
  const sendRequest = useSendFriendRequest();
  const block = useBlockUser();
  const busy = sendRequest.isPending || block.isPending;
  const trimmed = name.trim();

  function add(event?: FormEvent) {
    event?.preventDefault();
    if (!trimmed || busy) return;
    sendRequest.mutate(
      { name: trimmed },
      {
        onSuccess: (result) => {
          setName('');
          setStatus({
            tone: 'ok',
            text:
              result.status === 'accepted'
                ? `You and ${result.user.displayName} are now friends.`
                : `Request sent to ${result.user.displayName}.`,
          });
        },
        onError: (error) => setStatus({ tone: 'error', text: friendsErrorText(error) }),
      },
    );
  }

  function blockName() {
    if (!trimmed || busy) return;
    block.mutate(
      { name: trimmed },
      {
        onSuccess: () => {
          setName('');
          setStatus({ tone: 'ok', text: `${trimmed} is blocked.` });
        },
        onError: (error) => setStatus({ tone: 'error', text: friendsErrorText(error) }),
      },
    );
  }

  return (
    <form onSubmit={add} className="flex flex-col gap-1 px-1 pt-1">
      <div className="flex items-center gap-1">
        {/* A plain field on the panel's glass (no second glass layer). */}
        <input
          aria-label="Player name"
          placeholder="Player name"
          autoComplete="off"
          maxLength={DISPLAY_NAME_MAX + 8}
          value={name}
          aria-invalid={status?.tone === 'error' || undefined}
          onChange={(event) => {
            setName(event.target.value);
            setStatus(null);
          }}
          className="h-8 min-w-0 flex-1 rounded-md border border-[color:var(--glass-border)] bg-white/5 px-2.5 text-sm text-white outline-none placeholder:text-white/40 focus-visible:border-sky-300/80 aria-invalid:border-rose-400/80 max-sm:h-10"
        />
        <IconButton
          type="submit"
          aria-label="Send friend request"
          title="Add friend"
          disabled={!trimmed || busy}
        >
          <FontAwesomeIcon icon={faUserPlus} />
        </IconButton>
        <IconButton
          aria-label="Block player"
          title="Block"
          disabled={!trimmed || busy}
          onClick={blockName}
          className="hover:text-rose-300"
        >
          <FontAwesomeIcon icon={faBan} />
        </IconButton>
      </div>
      <p
        role="status"
        data-testid="friends-status"
        data-tone={status?.tone}
        className="min-h-0 px-1 text-xs empty:hidden data-[tone=error]:text-rose-300 data-[tone=ok]:text-emerald-300"
      >
        {status?.text}
      </p>
    </form>
  );
}

/**
 * The friends panel (ADR-075): add / block by name, requests (incoming accept / decline, outgoing
 * cancel), the friends list (offline greyed; Chat opens the private chat, ADR-079; Invite / Watch
 * are part C placeholders), and the blocked users in an accordion. Unfriending asks first
 * (`onConfirm`, owned by the button so the dialog outlives the panel).
 */
export function FriendsPanel({
  onConfirm,
  onClose,
}: {
  onConfirm: (action: ConfirmUserAction) => void;
  /** Closes the panel (opening a chat window does). */
  onClose?: () => void;
}) {
  const meId = useMeId();
  const { data, isError } = useFriends(undefined, meId !== null);
  const selfInGame = usePresenceStore(
    (s) => meId !== null && s.users.some((u) => u.id === meId && u.inGame),
  );
  const accept = useAcceptFriend();
  const decline = useDeclineFriend();
  const cancel = useCancelFriendRequest();
  const unblock = useUnblockUser();
  // Online friends first (presence order is by name; the list is by name too).
  const onlineIds = usePresenceStore((s) => s.users.map((u) => u.id).join(','));
  const online = new Set(onlineIds.split(','));
  const friends = data
    ? [...data.friends].sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)))
    : [];
  const hasRequests = !!data && data.incoming.length + data.outgoing.length > 0;

  return (
    <div data-testid="friends-panel" className="flex min-h-0 flex-col gap-1">
      <AddFriendForm />
      {isError && <p className="px-2 py-1 text-xs text-rose-300">Friends could not be loaded.</p>}
      <LobbyInvitesSection onAccept={() => onClose?.()} />
      {hasRequests && (
        <section aria-label="Requests" data-testid="friend-requests">
          <SectionTitle>Requests</SectionTitle>
          <ul className="flex flex-col">
            {data.incoming.map((user) => (
              <UserRow key={user.id} user={user} testId="incoming-request">
                <IconButton
                  aria-label={`Accept ${user.displayName}`}
                  title="Accept"
                  disabled={accept.isPending}
                  onClick={() => accept.mutate(user.id)}
                  className="text-emerald-300 hover:text-emerald-200"
                >
                  <FontAwesomeIcon icon={faCheck} />
                </IconButton>
                <IconButton
                  aria-label={`Decline ${user.displayName}`}
                  title="Decline"
                  disabled={decline.isPending}
                  onClick={() => decline.mutate(user.id)}
                  className="text-rose-300 hover:text-rose-200"
                >
                  <FontAwesomeIcon icon={faXmark} />
                </IconButton>
              </UserRow>
            ))}
            {data.outgoing.map((user) => (
              <UserRow key={user.id} user={user} testId="outgoing-request">
                <span className="pr-1 text-[11px] text-white/45">Sent</span>
                <IconButton
                  aria-label={`Cancel request to ${user.displayName}`}
                  title="Cancel request"
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate(user.id)}
                >
                  <FontAwesomeIcon icon={faXmark} />
                </IconButton>
              </UserRow>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Friends" data-testid="friend-list">
        <SectionTitle>
          Friends{data && data.friends.length > 0 ? ` (${data.friends.length})` : ''}
        </SectionTitle>
        {data && friends.length === 0 ? (
          <p className="px-1.5 pb-1 text-xs text-white/45">No friends yet. Add someone by name.</p>
        ) : (
          <ul className="flex flex-col">
            {friends.map((user) => (
              <FriendRow
                key={user.id}
                user={user}
                selfInGame={selfInGame}
                onUnfriend={(u) =>
                  onConfirm({ kind: 'unfriend', userId: u.id, displayName: u.displayName })
                }
                onChat={() => onClose?.()}
                meId={meId}
                onInvited={() => onClose?.()}
              />
            ))}
          </ul>
        )}
        <InviteStatus friends={friends} />
      </section>
      {data && data.blocked.length > 0 && (
        // On the panel's glass: no blur of its own (one glass layer per pixel).
        <GlassAccordion
          blur={false}
          glare={false}
          title={<span className="text-sm">Blocked ({data.blocked.length})</span>}
          data-testid="blocked-accordion"
          className={cn(
            'mt-1 rounded-xl [&_button[aria-expanded]]:min-h-9 [&_button[aria-expanded]]:px-3 [&_button[aria-expanded]]:py-1.5',
          )}
        >
          <ul className="flex flex-col px-1 pb-1">
            {data.blocked.map((user) => (
              <UserRow key={user.id} user={user} testId="blocked-row">
                <button
                  type="button"
                  aria-label={`Unblock ${user.displayName}`}
                  disabled={unblock.isPending}
                  onClick={() => unblock.mutate(user.id)}
                  className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-sky-200 outline-none hover:bg-white/10 focus-visible:ring-1 focus-visible:ring-sky-300 disabled:opacity-40"
                >
                  Unblock
                </button>
              </UserRow>
            ))}
          </ul>
        </GlassAccordion>
      )}
    </div>
  );
}
