import { CHAT_MAX_LENGTH } from '@drasil/shared';
import { faPaperPlane, faPeopleArrows, faPeopleLine } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassTextarea } from '../../../atoms/GlassTextarea';
import { useGameRelay, useGameSession } from '../useGameRelay';

/**
 * Chat composer: Enter sends, Shift+Enter starts a new line; at most `CHAT_MAX_LENGTH` characters
 * (the room rejects more). The text is cleared only when the relay accepted it.
 *
 * Spectators (human 2026-11-09, ADR-081): a channel switch left of the input — `faPeopleArrows`
 * the players' chat (read-only for them: input and send button disabled), `faPeopleLine` the
 * spectators' chat (they write there). Players have no switch (the spectators' chat does not exist
 * for them).
 */
export function ChatInput({
  focusOnOpen = false,
  className,
}: {
  /** Extra classes for the row (padding in the compact drawer). */
  className?: string;
  /** Marked `data-autofocus`: a bottom sheet focuses it when it opens. */
  focusOnOpen?: boolean;
}) {
  const { sendChat, setChatChannel } = useGameRelay();
  // Spectators read the players' chat but cannot write there (the room drops it); they write in
  // their own channel.
  const spectator = useGameSession((s) => s.spectator);
  const channel = useGameSession((s) => s.chatChannel);
  const readOnly = spectator && channel === 'players';
  const [text, setText] = useState('');
  const hintId = useId();
  const empty = text.trim().length === 0;

  const send = () => {
    if (empty) return;
    if (sendChat(text)) setText('');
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
    <form onSubmit={onSubmit} className={cn('flex shrink-0 items-end gap-1.5 p-1.5', className)}>
      {spectator && (
        <GlassButton
          type="button"
          blur={false}
          size="icon"
          data-testid="chat-channel"
          data-channel={channel}
          aria-label={
            channel === 'players'
              ? "Players' chat (read-only). Switch to the spectators' chat"
              : "Spectators' chat. Switch to the players' chat"
          }
          title={channel === 'players' ? "Players' chat" : "Spectators' chat"}
          onClick={() => setChatChannel(channel === 'players' ? 'spectators' : 'players')}
          className="size-9 shrink-0 data-[channel=spectators]:text-violet-200"
        >
          <FontAwesomeIcon icon={channel === 'players' ? faPeopleArrows : faPeopleLine} />
        </GlassButton>
      )}
      <GlassTextarea
        aria-label="Chat message"
        aria-describedby={hintId}
        placeholder={
          readOnly ? "Players' chat: read-only" : spectator ? 'Message spectators…' : 'Message…'
        }
        disabled={readOnly}
        rows={1}
        maxLength={CHAT_MAX_LENGTH}
        value={text}
        data-autofocus={focusOnOpen || undefined}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        className="max-h-24 min-h-9 min-w-0 flex-1 [field-sizing:content] font-sans text-sm"
      />
      <span id={hintId} className="sr-only">
        Enter sends, Shift+Enter adds a line. At most {CHAT_MAX_LENGTH} characters.
      </span>
      <GlassButton
        type="submit"
        blur={false}
        size="icon"
        aria-label="Send message"
        disabled={empty || readOnly}
        className="size-9 shrink-0"
      >
        <FontAwesomeIcon icon={faPaperPlane} />
      </GlassButton>
    </form>
  );
}

/**
 * The chat panel's title: "Chat" for players; spectators see which channel is shown (ADR-081).
 */
export function chatTitle(spectator: boolean, channel: 'players' | 'spectators'): string {
  if (!spectator) return 'Chat';
  return channel === 'players' ? "Players' chat" : "Spectators' chat";
}

export function ChatTitle() {
  const spectator = useGameSession((s) => s.spectator);
  const channel = useGameSession((s) => s.chatChannel);
  return chatTitle(spectator, channel);
}
