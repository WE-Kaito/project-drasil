import { faComments, faScroll } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { COMPACT_QUERY } from '../../../../state/compact';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassSheet } from '../../../atoms/GlassSheet';
import { CardDetailsDialog } from '../../cards/CardDetailsDialog';
import { boardUi, useBoardUi } from '../boardUiStore';
import { ChatInput } from '../chat/ChatInput';
import { ChatList } from '../chat/ChatList';
import { LogList } from '../log/LogList';

const close = () => boardUi.set({ sheet: null });

/** The two corner buttons (inside the board, top right, right of the opponent's avatar). */
export function CompactCommsButtons() {
  const sheet = useBoardUi((s) => s.sheet);
  return (
    <div data-testid="compact-comms" className="absolute top-0 right-0 z-40 flex gap-1">
      <GlassButton
        size="icon"
        aria-label="Log"
        aria-haspopup="dialog"
        aria-expanded={sheet === 'log'}
        className="size-7 min-h-7 min-w-7 text-xs"
        onClick={() => boardUi.set({ sheet: 'log' })}
      >
        <FontAwesomeIcon icon={faScroll} />
      </GlassButton>
      <GlassButton
        size="icon"
        aria-label="Chat"
        aria-haspopup="dialog"
        aria-expanded={sheet === 'chat'}
        className="size-7 min-h-7 min-w-7 text-xs"
        onClick={() => boardUi.set({ sheet: 'chat' })}
      >
        <FontAwesomeIcon icon={faComments} />
      </GlassButton>
    </div>
  );
}

/**
 * Compact landscape (divergence #67): log and chat as bottom sheets. A tapped card reference in
 * the log selects the card; the sheet's own (viewport) details dialog shows it on top, and closing
 * it returns to the log. Mounted only in compact.
 */
export function CompactCommsSheets({ cardsEnabled }: { cardsEnabled: boolean }) {
  const sheet = useBoardUi((s) => s.sheet);
  const logId = useId();
  const chatId = useId();
  return (
    <>
      <GlassSheet
        open={sheet === 'log'}
        onClose={close}
        labelledBy={logId}
        data-testid="log-sheet"
        header={
          <h2 id={logId} className="text-base font-semibold">
            Log
          </h2>
        }
      >
        <LogList className="flex-1 px-3 pb-3" />
      </GlassSheet>
      <GlassSheet
        open={sheet === 'chat'}
        onClose={close}
        labelledBy={chatId}
        data-testid="chat-sheet"
        header={
          <h2 id={chatId} className="text-base font-semibold">
            Chat
          </h2>
        }
      >
        <ChatList className="flex-1 px-3" />
        <ChatInput focusOnOpen />
      </GlassSheet>
      <CardDetailsDialog
        query={COMPACT_QUERY}
        cardsEnabled={cardsEnabled}
        suppress={sheet !== 'log'}
      />
    </>
  );
}
