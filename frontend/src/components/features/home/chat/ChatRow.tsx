import { replyCountLabel, type GlobalChatMessage } from '@drasil/shared';
import { faEllipsis } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Avatar } from '../../../atoms/Avatar';
import { RoundAvatar } from '../../../atoms/RoundAvatar';
import { useGlobalChat } from '../../../../state/globalChatStore';
import { useIsBlocked } from '../../friends/useFriendState';
import { ChatThread } from './ChatThread';
import { toggleGlobalChatThread } from './useGlobalChatConnection';

/** Opens the message's ellipsis menu below its button. */
export type OpenMessageMenu = (id: string, anchor: HTMLElement) => void;

/** "14:05" today, else "8 Nov, 14:05". Also the private chat's time label. */
export function formatTime(at: number) {
  const date = new Date(at);
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${time}`;
}

/** Author avatar like elsewhere (ADR-065): the Discord picture round when on, else the sprite. */
function ChatAvatar({ message, small }: { message: GlobalChatMessage; small: boolean }) {
  const { author } = message;
  const size = small ? 'size-6' : 'size-8';
  return author.discordAvatarUrl ? (
    <RoundAvatar src={author.discordAvatarUrl} alt="" className={cn(size, 'mt-0.5')} />
  ) : (
    <Avatar avatarId={author.avatarId} alt="" className={cn(size, 'mt-0.5')} />
  );
}

/** Avatar left; name + time, then the plain-text body (line breaks kept, long words wrap). */
function RowContent({
  message,
  small,
  footer,
}: {
  message: GlobalChatMessage;
  small: boolean;
  /** Under the body, left-aligned on the text column ("N replies"). */
  footer?: ReactNode;
}) {
  return (
    <>
      <ChatAvatar message={message} small={small} />
      <span className="flex min-w-0 flex-1 flex-col items-start">
        <span className="flex max-w-full items-baseline gap-2">
          <span
            className={cn('truncate font-semibold text-sky-100', small ? 'text-xs' : 'text-sm')}
          >
            {message.author.displayName}
          </span>
          <time
            dateTime={new Date(message.createdAt).toISOString()}
            className="shrink-0 text-[10px] text-white/45"
          >
            {formatTime(message.createdAt)}
          </time>
        </span>
        <span
          data-testid="chat-body"
          className={cn(
            'max-w-full text-left leading-snug whitespace-pre-wrap text-white/90 [overflow-wrap:anywhere] select-text',
            small ? 'text-xs' : 'text-[13px]',
          )}
        >
          {message.body}
        </span>
        {footer}
      </span>
    </>
  );
}

function MenuButton({ id, onMenu }: { id: string; onMenu: OpenMessageMenu }) {
  return (
    <button
      type="button"
      aria-label="Message options"
      aria-haspopup="menu"
      onClick={(event) => {
        event.stopPropagation();
        onMenu(id, event.currentTarget);
      }}
      className="absolute top-1 right-1 flex size-7 cursor-pointer items-center justify-center rounded-md text-white/50 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-sky-300 max-sm:size-9"
    >
      <FontAwesomeIcon icon={faEllipsis} />
    </button>
  );
}

/** A drag-selection of message text ends in a click: that click must not toggle the thread. */
const selectingText = () => (window.getSelection()?.toString().length ?? 0) > 0;

/**
 * One top-level message. Clicking it (anywhere but the ellipsis button) expands its replies and a
 * reply input below it; again collapses. "N replies" under the text, hidden at 0.
 */
export function ChatMessageRow({ id, onMenu }: { id: string; onMenu: OpenMessageMenu }) {
  const message = useGlobalChat((s) => s.byId[id]);
  const expanded = useGlobalChat((s) => s.expanded[id] === true);
  // Blocked authors' messages are hidden for the blocker (ADR-075; client-side, also live ones).
  const blocked = useIsBlocked(message?.author.id);
  if (!message || blocked) return null;
  const replies = replyCountLabel(message.replyCount);

  const toggle = (event: MouseEvent) => {
    if (event.type === 'click' && selectingText()) return;
    toggleGlobalChatThread(id);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggleGlobalChatThread(id);
  };

  return (
    <li data-testid="chat-message" data-id={id} className="relative">
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={`Message from ${message.author.displayName}`}
        onClick={toggle}
        onKeyDown={onKeyDown}
        data-expanded={expanded}
        className="flex cursor-pointer gap-2 rounded-md py-1.5 pr-9 pl-1.5 outline-none hover:bg-white/5 focus-visible:ring-1 focus-visible:ring-sky-300 data-[expanded=true]:bg-white/5"
      >
        <RowContent
          message={message}
          small={false}
          footer={
            replies && (
              <span
                data-testid="chat-reply-count"
                className="mt-0.5 text-[11px] font-semibold text-sky-300/90"
              >
                {replies}
              </span>
            )
          }
        />
      </div>
      <MenuButton id={id} onMenu={onMenu} />
      {expanded && <ChatThread parentId={id} onMenu={onMenu} />}
    </li>
  );
}

/** One reply: the same layout, smaller; no thread of its own. */
export function ChatReplyRow({ id, onMenu }: { id: string; onMenu: OpenMessageMenu }) {
  const message = useGlobalChat((s) => s.byId[id]);
  const blocked = useIsBlocked(message?.author.id);
  if (!message || blocked) return null;
  return (
    <li data-testid="chat-reply" data-id={id} className="relative">
      <div className="flex gap-1.5 rounded-md py-1 pr-9 pl-1">
        <RowContent message={message} small />
      </div>
      <MenuButton id={id} onMenu={onMenu} />
    </li>
  );
}
