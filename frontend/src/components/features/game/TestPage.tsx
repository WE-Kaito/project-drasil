import { faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect } from 'react';
import { GlassButton } from '../../atoms/GlassButton';
import { PageBar } from '../shell/PageBar';
import { boardUi } from './boardUiStore';
import { Board } from './Board';
import { StartScreen } from './StartScreen';
import { useGameRelay, useGameSession } from './useGameRelay';

/** `/test`: the single-player training board (local relay, seat 0 only). */
export function TestPage() {
  const status = useGameSession((s) => s.status);
  const { endGame } = useGameRelay();

  useEffect(
    () => () => {
      endGame();
      boardUi.reset();
    },
    [endGame],
  );

  return (
    <>
      <PageBar title="Test" pinned>
        {status === 'playing' && (
          <GlassButton
            blur={false}
            size="sm"
            icon={<FontAwesomeIcon icon={faRotateRight} />}
            onClick={() => {
              endGame();
              boardUi.reset();
            }}
          >
            New game
          </GlassButton>
        )}
      </PageBar>
      {/*
        From md the page height is fixed to the viewport (game shell: only the pinned page bar, 3.5rem + safe area): the shell
        is only min-h-dvh, so without a definite height the board row grew with the tallest
        child — a long card text in the details column stretched page and board, the hovered
        card slid away, the hover ended and everything snapped back (revision 4, item 4).
      */}
      <main className="mx-auto flex w-full max-w-[120rem] flex-1 flex-col p-2 pt-4 sm:p-4 md:h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] md:min-h-0 md:flex-none md:overflow-y-auto md:pt-2 md:pb-2">
        {status === 'playing' ? <Board /> : <StartScreen />}
      </main>
    </>
  );
}
