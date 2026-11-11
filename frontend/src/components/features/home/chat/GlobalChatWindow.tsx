import {
  faBan,
  faComments,
  faFlag,
  faTrash,
  faUserCheck,
  faUserClock,
  faUserPlus,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { GlassMenu, type GlassMenuEntry } from '../../../atoms/GlassMenu';
import { GlassWindow } from '../../../organisms/GlassWindow';
import { friendsErrorText, useBlockUser, useSendFriendRequest } from '../../../../data/friends';
import { useMe } from '../../../../data/useMe';
import { ConfirmUserDialog, type ConfirmUserAction } from '../../friends/ConfirmUserDialog';
import { ReportUserDialog, type ReportTarget } from '../../reports/ReportUserDialog';
import { useFriendState } from '../../friends/useFriendState';
import { useStickToBottom } from '../../../../hooks/useStickToBottom';
import { globalChat, useGlobalChat } from '../../../../state/globalChatStore';
import { ChatComposer } from './ChatComposer';
import { ChatMessageRow } from './ChatRow';
import { DeleteMessageDialog } from './DeleteMessageDialog';
import { loadOlderGlobalChat, useGlobalChatConnection } from './useGlobalChatConnection';

/** Distance from the top that loads the next older page, px. */
const LOAD_OLDER_AT = 48;

function StatusLabel() {
  const status = useGlobalChat((s) => s.status);
  return (
    <span
      data-testid="chat-status"
      data-status={status}
      className="flex items-center gap-1.5 pr-1 text-[11px] text-white/60"
    >
      <span
        aria-hidden="true"
        className="size-2 rounded-full bg-amber-300 data-[status=offline]:bg-white/30 data-[status=online]:bg-emerald-400"
        data-status={status}
      />
      {status === 'online' ? 'Live' : status === 'connecting' ? 'Connecting…' : 'Offline'}
    </span>
  );
}

/** The latest rejected post, shown for 3 s above the composer. */
function ChatNotice() {
  const notice = useGlobalChat((s) => s.notice);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => globalChat.clearNotice(notice.seq), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <p
      role="status"
      data-testid="chat-notice"
      className="min-h-0 px-2 text-[11px] text-rose-300 empty:hidden"
    >
      {notice?.text}
    </p>
  );
}

function MessageList({ onMenu }: { onMenu: (id: string, anchor: HTMLElement) => void }) {
  const topIds = useGlobalChat((s) => s.topIds);
  const status = useGlobalChat((s) => s.status);
  const loadingOlder = useGlobalChat((s) => s.loadingOlder);
  const ref = useRef<HTMLDivElement>(null);
  const stick = useStickToBottom(ref, topIds.length);
  const firstId = topIds[0];
  const prev = useRef<{ firstId: string | undefined; height: number }>({
    firstId: undefined,
    height: 0,
  });

  // An older page went in front: keep the messages that were in view where they were.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = prev.current;
    if (
      before.firstId !== undefined &&
      firstId !== before.firstId &&
      topIds.indexOf(before.firstId) > 0
    ) {
      el.scrollTop += el.scrollHeight - before.height;
    }
  }, [firstId, topIds]);
  useLayoutEffect(() => {
    prev.current = { firstId, height: ref.current?.scrollHeight ?? 0 };
  });

  const onScroll = () => {
    stick();
    const el = ref.current;
    if (el && el.scrollTop < LOAD_OLDER_AT) loadOlderGlobalChat();
  };

  return (
    <div
      ref={ref}
      role="log"
      aria-label="Global chat messages"
      onScroll={onScroll}
      className="scrollbar-glass min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 [overflow-anchor:none]"
    >
      {loadingOlder && <p className="py-1 text-center text-[11px] text-white/45">Loading…</p>}
      {topIds.length === 0 ? (
        <p className="px-1.5 py-1 text-[13px] text-white/45">
          {status === 'online'
            ? 'No messages yet. Say hi!'
            : status === 'connecting'
              ? 'Connecting…'
              : 'Chat is offline.'}
        </p>
      ) : (
        <ol data-testid="global-chat" className="flex flex-col gap-0.5">
          {topIds.map((id) => (
            <ChatMessageRow key={id} id={id} onMenu={onMenu} />
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Global chat window on the home page (ADR-071), a `GlassWindow` like the deck window: title bar
 * with the connection state, the message list (newest at the bottom; older pages load at the
 * top), and the composer bar. Joins the chat room while mounted.
 */
export function GlobalChatWindow({ className }: { className?: string }) {
  useGlobalChatConnection();
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const me = useMe().data;
  const meId = me && !me.banned ? me.id : null;
  const author = useGlobalChat((s) => (menu !== null ? s.byId[menu.id]?.author : undefined));
  const ownMessage = meId !== null && author?.id === meId;
  const relation = useFriendState(author?.id);
  const sendRequest = useSendFriendRequest();
  const block = useBlockUser();
  const [confirmBlock, setConfirmBlock] = useState<ConfirmUserAction | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  /**
   * Another user's message (ADR-075): "Add friend" sends a request (shows the state instead when
   * already friends or pending; an incoming request is accepted), "Block" asks first. An own
   * message: "Delete" instead.
   */
  const friendEntry = (): GlassMenuEntry | null => {
    if (!author || ownMessage) return null;
    if (relation === 'friend' || relation === 'outgoing') {
      return {
        id: 'add-friend',
        label: relation === 'friend' ? 'Friends' : 'Request sent',
        icon: <FontAwesomeIcon icon={relation === 'friend' ? faUserCheck : faUserClock} />,
        disabled: true,
        onSelect: () => {},
      };
    }
    return {
      id: 'add-friend',
      label: relation === 'incoming' ? 'Accept friend request' : 'Add friend',
      icon: <FontAwesomeIcon icon={faUserPlus} />,
      onSelect: () =>
        sendRequest.mutate(
          { userId: author.id },
          { onError: (error) => globalChat.notify(friendsErrorText(error)) },
        ),
    };
  };
  const friend = friendEntry();
  // "Report" (ADR-083): another user's message only; the report names the message.
  const report: GlassMenuEntry | null =
    menu !== null && author && !ownMessage
      ? {
          id: 'report',
          label: 'Report',
          icon: <FontAwesomeIcon icon={faFlag} />,
          onSelect: () =>
            setReportTarget({
              userId: author.id,
              displayName: author.displayName,
              context: 'chat',
              ref: menu.id,
            }),
        }
      : null;
  const entries: GlassMenuEntry[] = [...(report ? [report] : []), ...(friend ? [friend] : [])];
  if (menu !== null && author && !ownMessage) {
    entries.push({
      id: 'block',
      label: 'Block',
      icon: <FontAwesomeIcon icon={faBan} />,
      onSelect: () =>
        setConfirmBlock({ kind: 'block', userId: author.id, displayName: author.displayName }),
    });
  }
  if (menu !== null && ownMessage) {
    entries.push({
      id: 'delete',
      label: <span className="text-red-300">Delete</span>,
      icon: <FontAwesomeIcon icon={faTrash} className="text-red-300" />,
      separatorBefore: true,
      onSelect: () => setConfirmId(menu.id),
    });
  }
  const openMenu = (id: string, anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect();
    setMenu({ id, x: rect.left, y: rect.bottom });
  };

  return (
    <GlassWindow
      data-testid="chat-window"
      aria-label="Global chat"
      role="region"
      className={cn('min-h-0', className)}
      title={
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide">
          <FontAwesomeIcon icon={faComments} className="text-sky-200/90" />
          Global Chat
        </h2>
      }
      controls={<StatusLabel />}
    >
      <MessageList onMenu={openMenu} />
      <div className="shrink-0 border-t border-white/10">
        <ChatNotice />
        <ChatComposer className="p-1.5" />
      </div>
      <GlassMenu
        open={menu !== null}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        onClose={() => setMenu(null)}
        label="Message options"
        entries={entries}
      />
      <DeleteMessageDialog id={confirmId} onClose={() => setConfirmId(null)} />
      <ConfirmUserDialog
        action={confirmBlock}
        onClose={() => setConfirmBlock(null)}
        onConfirm={(action) => block.mutate({ userId: action.userId })}
      />
      <ReportUserDialog target={reportTarget} onClose={() => setReportTarget(null)} />
    </GlassWindow>
  );
}
