import { useEffect, useRef, useState } from 'react';
import { useCompact } from '../../../state/compact';
import { useGameStore } from '../../../state/gameStore';
import { IndicatorLayer } from '../../organisms/IndicatorLayer';
import { CardDetailsDialog } from '../cards/CardDetailsDialog';
import { CardDetailsPanel } from '../cards/CardDetailsPanel';
import { BoardDialogHost } from './boardDialogHost';
import { BoardInteractions } from './BoardInteractions';
import { useEffectBeams } from './effectBeams';
import { MulliganDialog } from './MulliganDialog';
import { BoardDnd } from './dnd/BoardDnd';
import { BoardDialogs } from './menus/BoardDialogs';
import { PlayerHalf } from './PlayerHalf';
import { useTableTilt } from './tableTilt';
import { MemoryBar, PhaseIndicator, UnsuspendAllButton } from './zones/Controls';
import { useGameSession } from './useGameRelay';
import { RevealFlight } from './zones/RevealFlight';
import { RevealOverlay } from './zones/RevealOverlay';

/** Feeds only the indicator list into the overlay (zero card renders when an arrow is added). */
function Indicators({ boardRef }: { boardRef: React.RefObject<HTMLDivElement | null> }) {
  const indicators = useGameStore((s) => s.indicators);
  return <IndicatorLayer indicators={indicators} containerRef={boardRef} />;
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
 * row (memory, unsuspend-all) and the own half, both from `PlayerHalf`, the phase button at the top
 * of the own breeding column (human 2026-10-25); in compact
 * landscape the two fields form one tilted table with the controls in flat side columns. Fixed
 * card sizes per breakpoint and viewport height, no zoom logic; zones are tint-only glass tiles over
 * the wave. At `xl` the card details column sits on the left, below it a tap opens the dialog.
 */
export function Board() {
  const boardRef = useRef<HTMLDivElement>(null);
  useTableTilt(boardRef);
  useDocumentLock();
  useEffectBeams();
  // In-game dialogs render inside the board (scoped overlay), so they need the element itself.
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  // Before a deck is picked the board is empty and card data must not be requested yet.
  const playing = useGameSession((s) => s.status === 'playing');
  // One phase button at a time: compact in the right side column, elsewhere at the top of the own
  // breeding column (human 2026-10-25); the tilted field cannot host a flat compact button.
  const compact = useCompact();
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
              className="game-board relative flex min-w-0 flex-1 flex-col gap-1.5 md:min-h-0 compact:min-h-0 compact:justify-end compact:gap-0 compact:px-(--table-side)"
            >
              <PlayerHalf mirrored />
              {/*
              Compact landscape (ADR-041): no row — the row is `display: contents` and its parts
              stand in the board's side columns beside the tilted table: the memory bar as a flat
              vertical column on the left, the phase button (with UNSUSPEND ALL above it) on the
              right, lying in the table's plane. Elsewhere the row holds memory, then unsuspend-all; the phase button sits at
              the top of the own breeding column (`breedingTop`, human 2026-10-25).
            */}
              <div
                data-testid="board-controls"
                className="flex h-10 shrink-0 items-center gap-2 compact:contents"
              >
                <div
                  data-testid="phase-column"
                  // Compact: a box as wide and high as the table plane, with the plane's transform
                  // and pivot (the own field's bottom edge, centred), so the buttons at its right
                  // end lie on the table along its slanted right edge (human 2026-10-25). Only the
                  // buttons take pointers.
                  className="contents compact:pointer-events-none compact:absolute compact:inset-x-0 compact:bottom-(--pivot-bottom) compact:flex compact:h-[calc(var(--field-h)*2+var(--plane-gap))] compact:origin-bottom compact:items-center compact:justify-end compact:[transform:var(--table-transform)] compact:[backface-visibility:hidden]"
                >
                  {/* Anchors UNSUSPEND ALL above the phase button, which never moves. */}
                  <div className="contents compact:pointer-events-auto compact:relative compact:flex compact:w-(--table-side) compact:justify-center">
                    <UnsuspendAllButton />
                    {compact && <PhaseIndicator />}
                  </div>
                </div>
                <MemoryBar />
                {/* Log button hidden for now (human 2026-10-25); `LogButton` + log dialog kept. */}
              </div>
              <PlayerHalf breedingTop={compact ? null : <PhaseIndicator />} />
              {/* Revealed cards: a centred overlay over the board, only while a seat reveals. */}
              <RevealOverlay />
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
