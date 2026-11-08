import { useGlobalChat } from '../../../../state/globalChatStore';
import { ChatComposer } from './ChatComposer';
import { ChatReplyRow, type OpenMessageMenu } from './ChatRow';

const EMPTY: string[] = [];

/** The expanded replies of a top-level message (oldest → newest) and the reply input. */
export function ChatThread({ parentId, onMenu }: { parentId: string; onMenu: OpenMessageMenu }) {
  const status = useGlobalChat((s) => s.threads[parentId]?.status ?? 'loading');
  const ids = useGlobalChat((s) => s.threads[parentId]?.ids ?? EMPTY);
  return (
    <div
      data-testid="chat-thread"
      className="mb-1.5 ml-[2.4rem] flex flex-col gap-1 border-l border-white/15 pl-2"
    >
      {status === 'loading' && ids.length === 0 && (
        <p className="py-1 text-[11px] text-white/45">Loading replies…</p>
      )}
      {status === 'error' && (
        <p className="py-1 text-[11px] text-rose-300/90">Replies could not be loaded.</p>
      )}
      {ids.length > 0 && (
        <ol aria-label="Replies" className="flex flex-col">
          {ids.map((id) => (
            <ChatReplyRow key={id} id={id} onMenu={onMenu} />
          ))}
        </ol>
      )}
      <ChatComposer parentId={parentId} className="pt-0.5 pb-1" />
    </div>
  );
}
