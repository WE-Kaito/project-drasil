import { useEffect } from 'react';
import { usePortraitPhone } from '../../../state/compact';
import { boardUi } from './boardUiStore';
import { Board } from './Board';
import { RotateScreen } from './RotateScreen';
import { TestPageBar } from './TestPageBar';
import { useGameRelay } from './useGameRelay';

/**
 * `/playground`: the single-player training board (local relay, seat 0 only). No start screen (human
 * 2026-10-24): the page bar's deck select starts the default deck right away and switches decks.
 */
export function TestPage() {
  const { endGame } = useGameRelay();
  const portraitPhone = usePortraitPhone();

  useEffect(
    () => () => {
      endGame();
      boardUi.reset();
    },
    [endGame],
  );

  return (
    <>
      <TestPageBar />
      {/*
        The page height is fixed to the viewport (game shell: only the pinned page bar, 3.5rem +
        safe area; the document itself is locked, `useDocumentLock`), so below md, where the board
        is taller, the main scrolls (overscroll contained) instead of the page. The shell itself
        is only min-h-dvh, so without a definite height the board row grew with the tallest
        child — a long card text in the details column stretched page and board, the hovered
        card slid away, the hover ended and everything snapped back (revision 4, item 4).
        Capped at Full HD (120rem) up to 1920 px; above that (side columns pinned open) the board
        takes all the width between them (human 2026-10-30).
      */}
      <main className="mx-auto flex h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] min-h-0 w-full max-w-[120rem] flex-none min-[1921px]:max-w-[160rem] flex-col overflow-y-auto overscroll-contain p-2 pt-4 sm:p-4 md:pt-2 md:pb-2 compact:h-dvh compact:overflow-clip compact:p-1">
        {/* Portrait phones: only the board view is swapped out; the relay and stores live on. */}
        {portraitPhone ? <RotateScreen /> : <Board />}
      </main>
    </>
  );
}
