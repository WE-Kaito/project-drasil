import { faIdCard } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState } from 'react';
import { useCompact } from '../../../state/compact';
import { useSidePanelOpen } from '../../../state/sidePanelStore';
import { useMediaQuery } from '../../../state/useMediaQuery';
import { useGameStore } from '../../../state/gameStore';
import { isSettled } from '../../../state/settledEffects';
import { IndicatorLayer } from '../../organisms/IndicatorLayer';
import { CardDetailsDialog } from '../cards/CardDetailsDialog';
import { CardDetailsPanel } from '../cards/CardDetailsPanel';
import { BoardDialogHost } from './boardDialogHost';
import { useBoardUi } from './boardUiStore';
import { BoardInteractions } from './BoardInteractions';
import { useEffectBeams } from './effectBeams';
import { MulliganDialog } from './MulliganDialog';
import { FinishingBlowDialog } from './end/FinishingBlowDialog';
import { GameEndOverlay } from './end/GameEndOverlay';
import { InactivityNotice } from './inactivity/InactivityNotice';
import { InactivityStopwatch } from './inactivity/InactivityStopwatch';
import { BoardDnd } from './dnd/BoardDnd';
import { BoardDialogs } from './menus/BoardDialogs';
import { PlayerHalf } from './PlayerHalf';
import { usePilePeekGuard } from './pilePeek';
import { useTableTilt } from './tableTilt';
import { CompactMemoryBar } from './zones/CompactMemoryBar';
import {
  CompactPassButton,
  MemoryBar,
  PhaseIndicator,
  UnsuspendAllButton,
  UnsuspendAllSlot,
} from './zones/Controls';
import { useGameSession } from './useGameRelay';
import { RevealFlight } from './zones/RevealFlight';
import { RevealOverlay } from './zones/RevealOverlay';
import { CardPreview } from './log/CardPreview';
import { ChatReadTracker, ChatUnreadIcon } from './chat/ChatUnread';
import { CommsColumn } from './side/CommsColumn';
import { CompactChatTab, CompactCommsSheets, CompactLogTab } from './side/CompactComms';
import { SidePanel } from './side/SidePanel';
import { TargetingChip } from './targeting/TargetingChip';
import { useMemoryRowAnchor } from './side/useMemoryRowAnchor';

/**
 * The board-scoped card details dialog, only while no details column shows the selection:
 * outside compact while the column is closed (incl. forced closed below 1180 px, or below
 * 1180 px + the log / chat width while that is open); in compact below 1280 px (from there the column is
 * always open); never while a compact sheet hosts its own. Its own component, so the open-state
 * subscriptions render only this.
 */
function BoardDetailsDialog({ host, playing }: { host: HTMLElement | null; playing: boolean }) {
  const compact = useCompact();
  const wide = useMediaQuery('(min-width: 1280px)');
  const open = useSidePanelOpen('details');
  const sheetOpen = useBoardUi((s) => s.sheet !== null);
  const shown = compact ? wide : open;
  return (
    <CardDetailsDialog
      query="all"
      cardsEnabled={playing}
      container={host}
      suppress={sheetOpen || shown}
    />
  );
}

/** Feeds only the indicator list into the overlay (zero card renders when an arrow is added). */
function Indicators({ boardRef }: { boardRef: React.RefObject<HTMLDivElement | null> }) {
  const indicators = useGameStore((s) => s.indicators);
  return <IndicatorLayer indicators={indicators} containerRef={boardRef} isSettled={isSettled} />;
}

/**
 * Locks the document while a board is mounted (`html[data-game-lock]`, index.css): no page scroll,
 * rubber-banding, pull-to-refresh or toolbar show / hide on phones. Other pages keep scrolling.
 */
function useDocumentLock() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.gameLock = 'true';
    return () => {
      delete root.dataset.gameLock;
    };
  }, []);
}

/**
 * The test board (revision 5): the opponent's half (seat 1, mirrored, read-only) above the control
 * row (memory) and the own half, both from `PlayerHalf`; the phase button below the opponent's
 * breeding column and UNSUSPEND ALL on top of the own one, both on the middle line's side (human
 * 2026-11-06, divergence #96); in compact
 * landscape the two fields form one tilted table with the controls in flat side columns. Fixed
 * card sizes per breakpoint and viewport height, no zoom logic; zones are tint-only glass tiles over
 * the wave. At `xl` the card details column sits on the left, below it a tap opens the dialog.
 */
export function Board() {
  const boardRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useTableTilt(boardRef);
  useMemoryRowAnchor(rootRef);
  useDocumentLock();
  useEffectBeams();
  usePilePeekGuard();
  // In-game dialogs render inside the board (scoped overlay), so they need the element itself.
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  // Before a deck is picked the board is empty and card data must not be requested yet.
  const playing = useGameSession((s) => s.status === 'playing');
  // One phase button at a time: compact in the right side column, elsewhere below the opponent's
  // breeding column (human 2026-11-06); the tilted field cannot host a flat compact button.
  const compact = useCompact();
  return (
    <BoardDialogHost value={host}>
      {/* `game-sizes`: the card size tokens (game.css) for the board and its side columns. */}
      <div ref={rootRef} className="game-sizes flex w-full flex-1 md:min-h-0 compact:min-h-0">
        {/* Shared paint for the IMMUNE light arc on every immune top card (`TopBadges`): one set
          of gradients for the whole board instead of a copy per card. */}
        <svg aria-hidden width="0" height="0" className="absolute">
          <defs>
            <linearGradient id="immune-arc-core" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#bfe6ff" stopOpacity="0" />
              <stop offset="0.3" stopColor="#bfe6ff" stopOpacity="0.75" />
              <stop offset="0.5" stopColor="#eef9ff" stopOpacity="1" />
              <stop offset="0.7" stopColor="#bfe6ff" stopOpacity="0.75" />
              <stop offset="1" stopColor="#bfe6ff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="immune-arc-glow" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#89cff0" stopOpacity="0" />
              <stop offset="0.5" stopColor="#89cff0" stopOpacity="0.55" />
              <stop offset="1" stopColor="#89cff0" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
        <SidePanel
          side="details"
          forceOpen={compact}
          tabIcon={<FontAwesomeIcon icon={faIdCard} />}
          tabLabel="Card details"
          testId="details-side"
        >
          <CardDetailsPanel cardsEnabled={playing} className="h-full min-h-0" />
        </SidePanel>
        <BoardDnd>
          <BoardInteractions>
            {/*
            Revision 5: both halves (the opponent's mirrored on top) with the control row between
            them, all inside the viewport from md. Card sizes step by viewport height (game.css).
          */}
            <div
              ref={(el) => {
                boardRef.current = el;
                setHost(el);
              }}
              data-testid="game-board"
              className="game-board relative flex min-w-0 flex-1 flex-col gap-1.5 md:min-h-0 compact:min-h-0 compact:justify-end compact:gap-0 compact:pl-(--table-side) compact:pr-(--table-side-r)"
            >
              <PlayerHalf mirrored breedingEdge={compact ? null : <PhaseIndicator />} />
              {/*
              Compact landscape (ADR-041): no row — the row is `display: contents` and its parts
              stand in the board's side columns beside the tilted table: the memory as a flat
              column of numbers with a draggable pointer on the left (`CompactMemoryBar`), the
              phase button (with UNSUSPEND ALL / PASS TURN right of it, human 2026-11-15, #136) on the right, lying in the table's plane (unchanged by #96). Elsewhere the row holds only the memory
              bar; the phase button and UNSUSPEND ALL sit in the breeding columns (`breedingEdge`).
            */}
              <div
                data-testid="board-controls"
                // Room for the pull tabs that reach 16 px (20 px below sm) into the board at this
                // row; symmetric, so the memory bar stays on the board's axis (reveal flip).
                className="flex h-10 shrink-0 items-center gap-2 px-5 max-sm:px-6 compact:contents"
              >
                <div
                  data-testid="phase-column"
                  // Compact: a box as high as the table plane, with the plane's transform and
                  // pivot (the own field's bottom edge, centred on the fields: it starts left of
                  // the board by the difference of the side columns), so the buttons at its right
                  // end lie on the table along its slanted right edge (human 2026-10-25). Only the
                  // buttons take pointers. Above the log / chat tabs (`z-50`, #139): where those
                  // reach the UNSUSPEND ALL / PASS button's outer edge, the button stays whole.
                  className="contents compact:pointer-events-none compact:absolute compact:z-50 compact:right-0 compact:left-[calc(var(--table-side)-var(--table-side-r))] compact:bottom-(--pivot-bottom) compact:flex compact:h-[calc(var(--field-h)*2+var(--plane-gap))] compact:origin-bottom compact:items-center compact:justify-end compact:[transform:var(--table-transform)] compact:[backface-visibility:hidden]"
                >
                  {/* The right side column: the phase button at its inner edge (it never moves),
                      UNSUSPEND ALL anchored right of it (#136), the pair centred on the middle
                      line; otherwise on my turn the round PASS button right of its lower half
                      (human 2027-01-01). */}
                  <div className="contents compact:pointer-events-auto compact:relative compact:flex compact:w-(--table-side-r) compact:justify-start">
                    {compact && <UnsuspendAllButton />}
                    {compact && <CompactPassButton />}
                    {compact && <PhaseIndicator />}
                  </div>
                </div>
                {compact ? <CompactMemoryBar /> : <MemoryBar />}
              </div>
              <PlayerHalf breedingEdge={compact ? null : <UnsuspendAllSlot />} />
              {/* Revealed cards: a centred overlay over the board, only while a seat reveals. */}
              <RevealOverlay />
              <Indicators boardRef={boardRef} />
              <TargetingChip />
              {/* Scoped to the board: its overlay is a child of `.game-board` (card size tokens). */}
              <MulliganDialog />
              {/* Game end (ADR-063): the defender's finishing-blow question, the end screen. */}
              <FinishingBlowDialog />
              <GameEndOverlay />
              {/* Inactivity timer (ADR-067): the opponent's notice; compact: the countdown
                  next to the memory column (the page bar hides behind its tab there). */}
              <InactivityNotice />
              <InactivityStopwatch placement="board" />
              {/* Compact: the log tab at the right edge below the page bar's tab (human
                  2026-10-30), the chat tab below it (human 2026-11-15, #139). */}
              {compact && <CompactLogTab />}
              {compact && <CompactChatTab />}
            </div>
          </BoardInteractions>
        </BoardDnd>
        {!compact && (
          <SidePanel
            side="comms"
            tabIcon={<ChatUnreadIcon />}
            tabLabel="Log and chat"
            testId="comms-side"
          >
            <CommsColumn />
          </SidePanel>
        )}
        <BoardDialogs />
        <RevealFlight />
        {/* Board-scoped: the page bar (and its compact pull-out handle) stays usable while open. */}
        <BoardDetailsDialog host={host} playing={playing} />
        {compact && <CompactCommsSheets cardsEnabled={playing} />}
        <ChatReadTracker compact={compact} />
        <CardPreview />
      </div>
    </BoardDialogHost>
  );
}
