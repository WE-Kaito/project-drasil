import { faComments } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect } from 'react';
import { cn } from '@/lib/utils';
import { chatRead, hasUnreadChat, useChatRead } from '../../../../state/chatReadStore';
import { useChatStore } from '../../../../state/chatStore';
import { useGameStore } from '../../../../state/gameStore';
import { useSidePanelOpen, useSidePanelsPinned } from '../../../../state/sidePanelStore';
import { useBoardUi } from '../boardUiStore';
import { useGameSession } from '../useGameRelay';

/**
 * Whether the chat holds a message from someone else the reader has not seen (`chatReadStore`).
 * Above Full HD the chat is pinned open, so never. Spectators: every message counts.
 */
function useChatUnread(): boolean {
  const pinned = useSidePanelsPinned();
  const spectator = useGameSession((s) => s.spectator);
  const seat = useGameStore((s) => s.seat);
  const seenAt = useChatRead((s) => s.seenAt);
  const unread = useChatStore((s) => hasUnreadChat(s.messages, spectator ? null : seat, seenAt));
  return unread && !pinned;
}

/**
 * Marks the chat read while it is visible: the log / chat side column open (always above Full
 * HD), or in compact landscape the chat drawer open. New messages arriving while visible are read
 * at once. Renders nothing; only it re-renders on a new message.
 */
export function ChatReadTracker({ compact }: { compact: boolean }) {
  const panelOpen = useSidePanelOpen('comms');
  const drawerOpen = useBoardUi((s) => s.sheet === 'chat');
  const visible = compact ? drawerOpen : panelOpen;
  const newest = useChatStore((s) => s.messages.reduce((max, m) => (m.at > max ? m.at : max), 0));
  useEffect(() => {
    if (visible && newest > 0) chatRead.markRead(newest);
  }, [visible, newest]);
  return null;
}

/**
 * The chat icon of the log / chat pull tab and the compact chat drawer handle. Unread messages
 * (human 2026-11-05): neon dodgerblue with a glow, blinking (opacity only) until read; with
 * reduced motion a steady glow.
 */
export function ChatUnreadIcon({ className }: { className?: string }) {
  const unread = useChatUnread();
  return (
    <span
      data-testid="chat-unread-icon"
      data-unread={unread}
      className={cn(
        'inline-flex',
        'data-[unread=true]:text-[#1e90ff] data-[unread=true]:[filter:drop-shadow(0_0_3px_#1e90ff)_drop-shadow(0_0_8px_rgba(30,144,255,0.85))]',
        'data-[unread=true]:animate-[chat-unread_1.1s_ease-in-out_infinite] motion-reduce:data-[unread=true]:animate-none',
        className,
      )}
    >
      <FontAwesomeIcon icon={faComments} />
    </span>
  );
}
