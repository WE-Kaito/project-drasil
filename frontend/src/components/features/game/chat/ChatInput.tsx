import { CHAT_MAX_LENGTH } from '@drasil/shared';
import { faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassTextarea } from '../../../atoms/GlassTextarea';
import { useGameRelay, useGameSession } from '../useGameRelay';

/**
 * Chat composer: Enter sends, Shift+Enter starts a new line; at most `CHAT_MAX_LENGTH` characters
 * (the room rejects more). The text is cleared only when the relay accepted it.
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
  const { sendChat } = useGameRelay();
  // Spectators read the chat but cannot write (the room drops their messages).
  const spectator = useGameSession((s) => s.spectator);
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
      <GlassTextarea
        aria-label="Chat message"
        aria-describedby={hintId}
        placeholder={spectator ? 'Spectators cannot chat' : 'Message…'}
        disabled={spectator}
        rows={1}
        maxLength={CHAT_MAX_LENGTH}
        value={text}
        data-autofocus={focusOnOpen || undefined}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        className="max-h-24 min-h-9 [field-sizing:content] font-sans text-sm"
      />
      <span id={hintId} className="sr-only">
        Enter sends, Shift+Enter adds a line. At most {CHAT_MAX_LENGTH} characters.
      </span>
      <GlassButton
        type="submit"
        blur={false}
        size="icon"
        aria-label="Send message"
        disabled={empty || spectator}
        className="size-9 shrink-0"
      >
        <FontAwesomeIcon icon={faPaperPlane} />
      </GlassButton>
    </form>
  );
}
