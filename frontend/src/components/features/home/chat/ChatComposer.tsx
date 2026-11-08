import { GLOBAL_CHAT_MAX_LENGTH } from '@drasil/shared';
import { faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassTextarea } from '../../../atoms/GlassTextarea';
import { useGlobalChat } from '../../../../state/globalChatStore';
import { sendGlobalChat } from './useGlobalChatConnection';

/**
 * Global chat composer: Enter sends, Shift+Enter adds a line, at most `GLOBAL_CHAT_MAX_LENGTH`
 * characters. With `parentId` it posts a reply (the thread's input, smaller). The text is cleared
 * only when the post went out.
 */
export function ChatComposer({ parentId, className }: { parentId?: string; className?: string }) {
  const online = useGlobalChat((s) => s.status === 'online');
  const [text, setText] = useState('');
  const hintId = useId();
  const empty = text.trim().length === 0;
  const reply = parentId !== undefined;

  const send = () => {
    if (empty || !online) return;
    if (sendGlobalChat(text, parentId)) setText('');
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
    <form onSubmit={onSubmit} className={cn('flex shrink-0 items-end gap-1.5', className)}>
      <GlassTextarea
        aria-label={reply ? 'Reply' : 'Chat message'}
        aria-describedby={hintId}
        placeholder={online ? (reply ? 'Reply…' : 'Message…') : 'Chat offline'}
        disabled={!online}
        rows={1}
        maxLength={GLOBAL_CHAT_MAX_LENGTH}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        className={cn(
          'max-h-24 [field-sizing:content] font-sans',
          reply ? 'min-h-8 py-1.5 text-xs' : 'min-h-9 text-sm',
        )}
      />
      <span id={hintId} className="sr-only">
        Enter sends, Shift+Enter adds a line. At most {GLOBAL_CHAT_MAX_LENGTH} characters.
      </span>
      <GlassButton
        type="submit"
        blur={false}
        size="sm"
        aria-label={reply ? 'Send reply' : 'Send'}
        disabled={empty || !online}
        className={cn('shrink-0 gap-1.5', reply ? 'h-8 px-2.5 text-xs' : 'h-9 px-3')}
      >
        <FontAwesomeIcon icon={faPaperPlane} />
        {!reply && <span>Send</span>}
      </GlassButton>
    </form>
  );
}
