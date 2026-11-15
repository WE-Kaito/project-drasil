import { faScroll } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { COMPACT_QUERY } from '../../../../state/compact';
import { GlassDrawer } from '../../../atoms/GlassDrawer';
import { GlassSheet } from '../../../atoms/GlassSheet';
import { PullTab } from '../../../atoms/PullTab';
import { CardDetailsDialog } from '../../cards/CardDetailsDialog';
import { boardUi, useBoardUi } from '../boardUiStore';
import { ChatInput, ChatTitle } from '../chat/ChatInput';
import { ChatUnreadIcon } from '../chat/ChatUnread';
import { ChatList } from '../chat/ChatList';
import { LogList } from '../log/LogList';

const close = () => boardUi.set({ sheet: null });
const openChat = () => boardUi.set({ sheet: 'chat' });

/**
 * Compact landscape (human 2026-10-30): the log tab at the screen's right edge, directly below the
 * page bar's side tab (`PageBar`, top `0.25rem`, 3 rem high); it opens the log bottom sheet.
 * 50 px high like the chat tab below it (human 2026-11-15, #139; before 40 px). Where the two
 * reach the PASS TURN / UNSUSPEND ALL button's outer edge, that button paints over them.
 */
export function CompactLogTab() {
  const open = useBoardUi((s) => s.sheet === 'log');
  return (
    <PullTab
      edge="right"
      aria-label="Log"
      aria-haspopup="dialog"
      aria-expanded={open}
      data-testid="log-tab"
      onClick={() => boardUi.set({ sheet: 'log' })}
      className="fixed top-[calc(env(safe-area-inset-top)+3.75rem)] right-0 z-40 h-[50px] text-xs"
    >
      <FontAwesomeIcon icon={faScroll} />
    </PullTab>
  );
}

/**
 * Compact landscape (human 2026-11-15, #139): the chat button, a pull tab like the log tab right
 * below it at the screen's right edge (same style and size, 50 px high, 4 px apart); a tap (or Enter / Space) opens the chat drawer, which comes in from the
 * bottom as before. Its icon blinks while there are unread messages (`ChatUnreadIcon`). Before
 * (human 2026-10-30): a drag-up handle in the board's bottom-left / bottom-right corner.
 */
export function CompactChatTab() {
  const open = useBoardUi((s) => s.sheet === 'chat');
  return (
    <PullTab
      edge="right"
      aria-label="Chat"
      aria-haspopup="dialog"
      aria-expanded={open}
      data-testid="chat-tab"
      onClick={openChat}
      className="fixed top-[calc(env(safe-area-inset-top)+3.75rem+54px)] right-0 z-40 h-[50px] text-xs"
    >
      <ChatUnreadIcon />
    </PullTab>
  );
}

/**
 * Compact landscape (divergence #67, revised 2026-10-30): the log as a bottom sheet, the chat as a
 * near-full-screen drawer from the bottom. A tapped card reference in the log selects the card; the
 * sheet's own (viewport) details dialog shows it on top, and closing it returns to the log.
 * Mounted only in compact.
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
      <GlassDrawer
        open={sheet === 'chat'}
        onClose={close}
        labelledBy={chatId}
        data-testid="chat-sheet"
        footer={
          // flush-bottom drawer: the row carries the bottom safe-area inset; left edge in line
          // with the title and the messages (px-4)
          <ChatInput
            focusOnOpen
            className="gap-2 border-t border-white/10 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          />
        }
        header={
          <h2 id={chatId} className="text-base font-semibold">
            <ChatTitle />
          </h2>
        }
      >
        <ChatList className="flex-1 px-4 pt-0 pb-2" />
      </GlassDrawer>
      <CardDetailsDialog
        query={COMPACT_QUERY}
        cardsEnabled={cardsEnabled}
        suppress={sheet !== 'log'}
      />
    </>
  );
}
