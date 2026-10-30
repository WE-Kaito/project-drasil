import { useRef } from 'react';
import { cn } from '@/lib/utils';
import { useStickToBottom } from '../../../../hooks/useStickToBottom';
import { useChatStore } from '../../../../state/chatStore';
import { useGameStore } from '../../../../state/gameStore';

const time = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/**
 * Chat messages as broadcast by the room (ADR-045), newest at the bottom: own messages right in
 * the own side colour ("You"), the opponent's left in theirs. Follows new messages unless the
 * reader scrolled up.
 */
export function ChatList({ className }: { className?: string }) {
  const messages = useChatStore((s) => s.messages);
  const seat = useGameStore((s) => s.seat);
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
            const mine = m.seat === seat;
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
                    {mine ? 'You' : 'Opponent'}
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
