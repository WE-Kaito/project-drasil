import { DM_MAX_LENGTH, type DmLogEntry, type FriendUser } from '@drasil/shared';
import { faPaperPlane, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { sendDirectMessage } from '../../../colyseus/adapter';
import { useFriends } from '../../../data/friends';
import { useStickToBottom } from '../../../hooks/useStickToBottom';
import { dm, useDm, useDmConversation } from '../../../state/dmStore';
import { useMediaQuery } from '../../../state/useMediaQuery';
import { usePresenceStore } from '../../../state/presenceStore';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassTextarea } from '../../atoms/GlassTextarea';
import { IconButton } from '../../atoms/IconButton';
import { GlassWindow } from '../../organisms/GlassWindow';
import { formatTime } from '../home/chat/ChatRow';
import { FriendAvatar } from './FriendAvatar';
import { useFriendState, useIsInGame, useIsOnline, useMeId } from './useFriendState';

/** The friend's state in the title bar: online / in a game / offline. */
function PeerStatus({ peerId }: { peerId: string }) {
  const online = useIsOnline(peerId);
  const playing = useIsInGame(peerId);
  const status = playing ? 'in-game' : online ? 'online' : 'offline';
  return (
    <span
      data-testid="dm-peer-status"
      data-status={status}
      className="flex items-center gap-1 text-[10px] font-normal text-white/60"
    >
      <span
        aria-hidden="true"
        data-status={status}
        className="size-1.5 rounded-full bg-white/30 data-[status=in-game]:bg-amber-300 data-[status=online]:bg-emerald-400"
      />
      {playing ? 'In a game' : online ? 'Online' : 'Offline'}
    </span>
  );
}

/** One message: mine right (sky tint), theirs left; time below; the queued hint under mine. */
function DmRow({ entry, peerName }: { entry: DmLogEntry; peerName: string }) {
  return (
    <li
      data-testid="dm-message"
      data-id={entry.id}
      data-mine={entry.mine}
      className="group flex flex-col items-start data-[mine=true]:items-end"
    >
      <span
        data-testid="dm-body"
        className="max-w-[85%] rounded-lg bg-white/10 px-2.5 py-1.5 text-left text-[13px] leading-snug whitespace-pre-wrap text-white/90 [overflow-wrap:anywhere] select-text group-data-[mine=true]:bg-sky-500/25"
      >
        {entry.body}
      </span>
      <time
        dateTime={new Date(entry.createdAt).toISOString()}
        className="px-1 pt-0.5 text-[10px] text-white/40"
      >
        {formatTime(entry.createdAt)}
      </time>
      {entry.queued && (
        <span data-testid="dm-queued-hint" className="px-1 text-[10px] text-white/45 italic">
          Delivered when {peerName} comes online
        </span>
      )}
    </li>
  );
}

function DmList({ peer }: { peer: FriendUser }) {
  const entries = useDmConversation(peer.id);
  const ref = useRef<HTMLDivElement>(null);
  const stick = useStickToBottom(ref, entries.length, true);
  return (
    <div
      ref={ref}
      role="log"
      aria-label={`Messages with ${peer.displayName}`}
      onScroll={stick}
      className="scrollbar-glass min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 [overflow-anchor:none]"
    >
      {entries.length === 0 ? (
        <p className="px-1 py-1 text-[12px] text-white/45">
          No messages yet. Chats are kept on this device for 3 days.
        </p>
      ) : (
        <ol data-testid="dm-list" className="flex flex-col gap-1.5">
          {entries.map((entry) => (
            <DmRow key={entry.id} entry={entry} peerName={peer.displayName} />
          ))}
        </ol>
      )}
    </div>
  );
}

/** The latest rejected send for this friend, shown for 3 s above the composer. */
function DmNotice({ peerId }: { peerId: string }) {
  const notice = useDm((s) => (s.notice?.peer === peerId ? s.notice : null));
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => dm.clearNotice(notice.seq), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <p
      role="status"
      data-testid="dm-notice"
      className="min-h-0 px-2 pt-1 text-[11px] text-rose-300 empty:hidden"
    >
      {notice?.text}
    </p>
  );
}

/** Enter sends, Shift+Enter adds a line; disabled while not connected or no longer friends. */
function DmComposer({ peer }: { peer: FriendUser }) {
  const connected = usePresenceStore((s) => s.status === 'online');
  const isFriend = useFriendState(peer.id) === 'friend';
  const desktop = useMediaQuery('(min-width: 768px)');
  const [text, setText] = useState('');
  const hintId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  // Desktop: type right away (after the friends panel handed focus back to its button). Phones:
  // no keyboard popping up over the sheet.
  useEffect(() => {
    if (!desktop) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [desktop]);
  const empty = text.trim().length === 0;
  const enabled = connected && isFriend;

  const send = () => {
    if (empty || !enabled) return;
    if (sendDirectMessage(peer.id, text)) setText('');
    else dm.notify(peer.id, 'Not connected. Try again in a moment.');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };

  return (
    <form onSubmit={onSubmit} className="flex shrink-0 items-end gap-1.5 p-1.5">
      <GlassTextarea
        aria-label={`Message ${peer.displayName}`}
        aria-describedby={hintId}
        placeholder={
          !isFriend ? 'You are no longer friends.' : connected ? 'Message…' : 'Connecting…'
        }
        ref={input}
        disabled={!enabled}
        rows={1}
        maxLength={DM_MAX_LENGTH}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        className="max-h-24 min-h-9 [field-sizing:content] font-sans text-sm"
      />
      <span id={hintId} className="sr-only">
        Enter sends, Shift+Enter adds a line. At most {DM_MAX_LENGTH} characters.
      </span>
      <GlassButton
        type="submit"
        blur={false}
        size="sm"
        aria-label="Send"
        disabled={empty || !enabled}
        className="h-9 shrink-0 px-3"
      >
        <FontAwesomeIcon icon={faPaperPlane} />
      </GlassButton>
    </form>
  );
}

function DirectChatWindow({ peer }: { peer: FriendUser }) {
  // Whatever arrives while the page is hidden stays unread until it is visible again.
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) dm.markRead(peer.id);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [peer.id]);

  return (
    // Docked bottom-right on desktop; a full-width bottom sheet on phones. Its own fixed layer,
    // outside the board tree: opening it or a new message never renders the game.
    <div
      data-testid="dm-window"
      data-peer-id={peer.id}
      onKeyDown={(event) => {
        if (event.key === 'Escape') dm.close();
      }}
      className="fixed right-4 bottom-4 z-[55] flex h-[26rem] max-h-[calc(100dvh-5rem)] w-80 max-md:inset-x-0 max-md:right-0 max-md:bottom-0 max-md:h-[min(70dvh,32rem)] max-md:w-auto max-md:pb-[env(safe-area-inset-bottom)]"
    >
      <GlassWindow
        role="region"
        aria-label={`Chat with ${peer.displayName}`}
        className="min-h-0 w-full max-md:rounded-b-none"
        title={
          <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <FriendAvatar user={peer} className="size-6 shrink-0" />
            <span className="flex min-w-0 flex-col leading-tight">
              <span data-testid="dm-peer-name" className="truncate">
                {peer.displayName}
              </span>
              <PeerStatus peerId={peer.id} />
            </span>
          </h2>
        }
        controls={
          <IconButton
            aria-label="Close chat"
            title="Close"
            onClick={() => dm.close()}
            className="size-7 max-sm:size-9"
          >
            <FontAwesomeIcon icon={faXmark} />
          </IconButton>
        }
      >
        <DmList peer={peer} />
        <div className="shrink-0 border-t border-white/10">
          <DmNotice peerId={peer.id} />
          <DmComposer peer={peer} />
        </div>
      </GlassWindow>
    </div>
  );
}

/**
 * The private chat dock (ADR-079), mounted once in the session layout: loads the signed-in user's
 * stored history and renders the one open chat window (the friends panel's Chat button opens it).
 */
export function DirectChatDock() {
  const meId = useMeId();
  useEffect(() => dm.begin(meId), [meId]);
  const opened = useDm((s) => s.open);
  // The current name / avatar from the friends list; the opened copy once they are no friend.
  const { data: current } = useFriends(
    (list) => list.friends.find((u) => u.id === opened?.id) ?? null,
    meId !== null && opened !== null,
  );
  const peer = current ?? opened;
  if (!peer || meId === null) return null;
  return <DirectChatWindow key={peer.id} peer={peer} />;
}
