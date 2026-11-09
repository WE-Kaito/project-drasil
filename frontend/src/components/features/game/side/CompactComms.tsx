import { faScroll } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, type KeyboardEvent } from 'react';
import { COMPACT_QUERY } from '../../../../state/compact';
import { GlassDrawer, useDrawerDrag } from '../../../atoms/GlassDrawer';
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
 * The chat drawer's panel element, outside React state (like `cardRegistry`): the pull handle on
 * the board drags the drawer that is portalled to the body.
 */
const chatPanel: { current: HTMLDivElement | null } = { current: null };

/**
 * Compact landscape (human 2026-10-30): the log tab at the screen's right edge, directly below the
 * page bar's side tab (`PageBar`, top `0.25rem`, 3 rem high); it opens the log bottom sheet.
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
      className="fixed top-[calc(env(safe-area-inset-top)+3.75rem)] right-0 z-40 h-10 text-xs"
    >
      <FontAwesomeIcon icon={faScroll} />
    </PullTab>
  );
}

/**
 * Compact landscape (human 2026-10-30, 2): the chat drawer's handle, in the board's bottom-left
 * corner — the strip below the own field, right of the memory bar, left of the hand cell (the
 * mirror of the own avatar's slot). The button fills that free slot (the touch target) except its
 * right 12 px, where the turned end card of a full hand arch reaches in; the visible tab sits at
 * its bottom, flush with the screen's bottom edge (human 2026-10-30, 3): `-bottom-1` undoes the
 * main's compact `p-1`, the bottom safe-area inset is added to its height, square bottom corners. Only a drag upwards opens the drawer (it follows the finger from
 * the bottom; snaps open past the threshold or on a fling); a tap does nothing. Keyboard fallback:
 * Enter / Space on the focused handle.
 */
export function CompactChatHandle() {
  const open = useBoardUi((s) => s.sheet === 'chat');
  const drag = useDrawerDrag(chatPanel, 'open', openChat);
  const hintId = useId();
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openChat();
  };
  return (
    <button
      type="button"
      aria-label="Chat"
      aria-describedby={hintId}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-testid="chat-handle"
      {...drag}
      onKeyDown={onKeyDown}
      className="group/chat absolute -bottom-1 left-(--table-side) z-40 flex h-[calc(var(--pivot-bottom)+2px+env(safe-area-inset-bottom))] w-[calc(var(--col-w)-12px)] cursor-grab touch-none items-end justify-center outline-none active:cursor-grabbing"
    >
      <span id={hintId} className="sr-only">
        Drag up to open the chat, or press Enter.
      </span>
      <span
        aria-hidden
        data-testid="chat-handle-tab"
        className="flex h-[calc(var(--pivot-bottom)-4px+env(safe-area-inset-bottom))] w-[min(calc(var(--col-w)-12px),3.5rem)] flex-col items-center justify-center gap-0.5 pb-[env(safe-area-inset-bottom)] rounded-t-lg rounded-b-none border border-b-0 border-[color:var(--glass-border)] bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient-window)] text-xs text-sky-100 shadow-[0_-6px_18px_-8px_rgba(0,0,0,0.6)] backdrop-blur-[var(--glass-blur)] saturate-[var(--glass-saturate)] group-hover/chat:text-white group-focus-visible/chat:ring-2 group-focus-visible/chat:ring-sky-300"
      >
        <span className="h-0.5 w-5 rounded-full bg-white/50" />
        <ChatUnreadIcon />
      </span>
    </button>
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
        panelRef={chatPanel}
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
