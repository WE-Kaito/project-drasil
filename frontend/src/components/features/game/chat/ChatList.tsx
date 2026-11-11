import { spectatorChatReportRef } from '@drasil/shared';
import { useRef } from 'react';
import { cn } from '@/lib/utils';
import { useContextMenu } from '../../../../hooks/useContextMenu';
import { useStickToBottom } from '../../../../hooks/useStickToBottom';
import { useChatStore } from '../../../../state/chatStore';
import { useGameStore } from '../../../../state/gameStore';
import { useMe } from '../../../../data/useMe';
import { GlassMenu } from '../../../atoms/GlassMenu';
import { useUserMenu } from '../../friends/useUserMenu';
import { useGameSession } from '../useGameRelay';

const time = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/**
 * Chat messages as broadcast by the room (ADR-045), newest at the bottom: own messages right in
 * the own side colour ("You"), the opponent's left in theirs. Spectators: every message left,
 * labelled with its sender's name. Follows new messages unless the
 * reader scrolled up.
 */
export function ChatList({ className }: { className?: string }) {
  // Spectators (ADR-081): the spectators' channel shows their own chat instead.
  const channel = useGameSession((s) => (s.spectator ? s.chatChannel : 'players'));
  return channel === 'spectators' ? (
    <SpectatorChatList className={className} />
  ) : (
    <PlayersChatList className={className} />
  );
}

/**
 * The spectators' chat (ADR-081): every message with its sender's name; the reader's own ones
 * right ("You"), like the players' chat. Another spectator's message has a context menu
 * (right-click / long press, human 2026-11-11, ADR-084) with the opponent avatar menu's entries:
 * Add friend, Block, Report (context `spectatorChat`, the game and message as `ref`).
 */
function SpectatorChatList({ className }: { className?: string }) {
  const messages = useChatStore((s) => s.spectatorMessages);
  const gameId = useGameSession((s) => s.gameId);
  const { data: me } = useMe();
  const meId = me && !me.banned ? me.id : null;
  const ref = useRef<HTMLDivElement>(null);
  const onScroll = useStickToBottom(ref, messages.length, true);
  // Event delegation: the message row under the pointer, never an own one.
  const { menu, close, handlers } = useContextMenu((el) => {
    const id = el.closest<HTMLElement>('[data-message-id]')?.dataset.messageId;
    const m = id ? useChatStore.getState().spectatorMessages.find((x) => x.id === id) : undefined;
    return m && m.userId !== meId ? m : null;
  });
  const target = menu?.target;
  const { entries, dialogs } = useUserMenu(
    target && gameId
      ? {
          userId: target.userId,
          displayName: target.displayName,
          report: { context: 'spectatorChat', ref: spectatorChatReportRef(gameId, target.id) },
        }
      : null,
  );
  return (
    <div
      ref={ref}
      role="log"
      aria-label="Spectator chat messages"
      onScroll={onScroll}
      className={cn(
        'scrollbar-glass min-h-0 overflow-y-auto overscroll-contain p-1.5 text-[13px]',
        className,
      )}
    >
      {messages.length === 0 ? (
        <p className="px-1 text-white/40">No spectator messages yet.</p>
      ) : (
        <ol data-testid="spectator-chat" className="flex flex-col gap-1.5" {...handlers}>
          {messages.map((m) => {
            const mine = m.userId === meId;
            return (
              <li
                key={m.id}
                data-testid="spectator-chat-message"
                data-message-id={m.id}
                data-mine={mine}
                className="flex max-w-[85%] flex-col gap-0.5 self-start data-[mine=true]:items-end data-[mine=true]:self-end"
              >
                <span className="px-1 text-[10px] text-white/50">
                  <span
                    className={
                      mine
                        ? 'font-bold text-sky-300 uppercase'
                        : 'font-bold text-violet-300 uppercase'
                    }
                  >
                    {mine ? 'You' : m.displayName}
                  </span>{' '}
                  {time(m.at)}
                </span>
                <span
                  className={cn(
                    'rounded-lg px-2 py-1 leading-snug break-words whitespace-pre-wrap',
                    mine
                      ? 'rounded-br-sm bg-sky-400/20 text-sky-50'
                      : 'rounded-bl-sm bg-violet-400/15 text-violet-50',
                  )}
                >
                  {m.text}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <GlassMenu
        open={menu !== null && entries.length > 0}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        onClose={close}
        label={target ? `Options for ${target.displayName}` : 'Spectator options'}
        entries={entries}
      />
      {dialogs}
    </div>
  );
}

function PlayersChatList({ className }: { className?: string }) {
  const messages = useChatStore((s) => s.messages);
  const seat = useGameStore((s) => s.seat);
  // Spectators have no own messages: each is labelled with its sender's name (seat 0 = bottom).
  const spectator = useGameSession((s) => s.spectator);
  const bottomName = useGameSession((s) => s.bottomName);
  const topName = useGameSession((s) => s.topName);
  const ref = useRef<HTMLDivElement>(null);
  const onScroll = useStickToBottom(ref, messages.length, true);
  return (
    <div
      ref={ref}
      role="log"
      aria-label="Chat messages"
      onScroll={onScroll}
      className={cn(
        'scrollbar-glass min-h-0 overflow-y-auto overscroll-contain p-1.5 text-[13px]',
        className,
      )}
    >
      {messages.length === 0 ? (
        <p className="px-1 text-white/40">No messages yet.</p>
      ) : (
        <ol data-testid="chat" className="flex flex-col gap-1.5">
          {messages.map((m) => {
            const mine = !spectator && m.seat === seat;
            // Spectators: the sender by seat (the bottom seat follows "Swap perspective").
            const sender = spectator
              ? ((m.seat === seat ? bottomName : topName) ?? `Player ${m.seat + 1}`)
              : 'Opponent';
            return (
              <li
                key={m.id}
                data-testid="chat-message"
                data-mine={mine}
                className="flex max-w-[85%] flex-col gap-0.5 self-start data-[mine=true]:items-end data-[mine=true]:self-end"
              >
                <span className="px-1 text-[10px] text-white/50">
                  <span
                    className={
                      mine
                        ? 'font-bold text-sky-300 uppercase'
                        : 'font-bold text-pink-300 uppercase'
                    }
                  >
                    {mine ? 'You' : sender}
                  </span>{' '}
                  {time(m.at)}
                </span>
                <span
                  className={cn(
                    'rounded-lg px-2 py-1 leading-snug break-words whitespace-pre-wrap',
                    mine
                      ? 'rounded-br-sm bg-sky-400/20 text-sky-50'
                      : 'rounded-bl-sm bg-pink-400/15 text-pink-50',
                  )}
                >
                  {m.text}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
