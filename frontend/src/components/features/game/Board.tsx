import { useRef, useState } from 'react';
import { useGameStore } from '../../../state/gameStore';
import { IndicatorLayer } from '../../organisms/IndicatorLayer';
import { CardDetailsDialog } from '../cards/CardDetailsDialog';
import { CardDetailsPanel } from '../cards/CardDetailsPanel';
import { BoardDialogHost } from './boardDialogHost';
import { BoardInteractions } from './BoardInteractions';
import { MulliganDialog } from './MulliganDialog';
import { BoardDnd } from './dnd/BoardDnd';
import { BoardDialogs } from './menus/BoardDialogs';
import { PlayerHalf } from './PlayerHalf';
import { useTableTilt } from './tableTilt';
import { LogButton, MemoryBar, PhaseIndicator, UnsuspendAllButton } from './zones/Controls';
import { useGameSession } from './useGameRelay';
import { RevealFlight } from './zones/RevealFlight';

/** Feeds only the indicator list into the overlay (zero card renders when an arrow is added). */
function Indicators({ boardRef }: { boardRef: React.RefObject<HTMLDivElement | null> }) {
  const indicators = useGameStore((s) => s.indicators);
  return <IndicatorLayer indicators={indicators} containerRef={boardRef} />;
}

/**
 * The test board (revision 5): the opponent's half (seat 1, mirrored, read-only) above the control
 * row (phase, memory, unsuspend-all, token, log) and the own half, both from `PlayerHalf`. Fixed
 * card sizes per breakpoint and viewport height, no zoom logic; zones are tint-only glass tiles over
 * the wave. At `xl` the card details column sits on the left, below it a tap opens the dialog.
 */
export function Board() {
  const boardRef = useRef<HTMLDivElement>(null);
  useTableTilt(boardRef);
  // In-game dialogs render inside the board (scoped overlay), so they need the element itself.
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  // Before a deck is picked the board is empty and card data must not be requested yet.
  const playing = useGameSession((s) => s.status === 'playing');
  return (
    <BoardDialogHost value={host}>
      <div className="flex w-full flex-1 gap-3 md:min-h-0 compact:min-h-0">
        <CardDetailsPanel
          cardsEnabled={playing}
          className="hidden h-full min-h-0 w-[min(22rem,24vw)] shrink-0 overflow-hidden xl:block"
        />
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
              className="game-board relative flex min-w-0 flex-1 flex-col gap-1.5 md:min-h-0 compact:min-h-0 compact:gap-1"
            >
              <PlayerHalf mirrored />
              <div
                data-testid="board-controls"
                className="flex shrink-0 flex-wrap items-center gap-2 md:h-10 md:flex-nowrap compact:h-[30px] compact:flex-nowrap compact:gap-1"
              >
                <PhaseIndicator />
                <MemoryBar />
                <UnsuspendAllButton />
                <div className="ml-auto flex items-center gap-2">
                  <LogButton />
                </div>
              </div>
              <PlayerHalf />
              <Indicators boardRef={boardRef} />
              {/* Scoped to the board: its overlay is a child of `.game-board` (card size tokens). */}
              <MulliganDialog />
            </div>
          </BoardInteractions>
        </BoardDnd>
        <BoardDialogs />
        <RevealFlight />
        {/* Board-scoped: the page bar (and its compact pull-out handle) stays usable while open. */}
        <CardDetailsDialog query="(max-width: 1279px)" cardsEnabled={playing} container={host} />
      </div>
    </BoardDialogHost>
  );
}
