import { logChatSplitStore } from '../../../../state/detailsSplitStore';
import { SplitColumn } from '../../cards/SplitColumn';
import { ChatInput, ChatTitle } from '../chat/ChatInput';
import { ChatList } from '../chat/ChatList';
import { LogList } from '../log/LogList';

const heading =
  'shrink-0 px-2 pt-1.5 pb-0.5 text-[11px] font-bold tracking-widest text-white/60 uppercase';

/**
 * The right column of the game page (divergence #67): the game log on top, the chat below, in
 * the card details' split window (same frame and draggable separator; the split is persisted
 * separately, `drasil.logChatSplit`).
 */
export function CommsColumn() {
  return (
    <aside aria-label="Log and chat" className="h-full min-h-0">
      <SplitColumn
        store={logChatSplitStore}
        testIds={{ window: 'comms-window', top: 'log-pane', bottom: 'chat-pane' }}
        separatorLabel="Resize log and chat"
        topClassName="flex min-h-0 flex-col"
        bottomClassName="flex min-h-0 flex-1 flex-col"
        top={
          <section aria-labelledby="game-log-heading" className="flex min-h-0 flex-1 flex-col">
            <h2 id="game-log-heading" className={heading}>
              Log
            </h2>
            <LogList className="flex-1" />
          </section>
        }
        bottom={
          <section aria-labelledby="game-chat-heading" className="flex min-h-0 flex-1 flex-col">
            <h2 id="game-chat-heading" data-testid="chat-heading" className={heading}>
              <ChatTitle />
            </h2>
            <ChatList className="flex-1" />
            <ChatInput />
          </section>
        }
      />
    </aside>
  );
}
