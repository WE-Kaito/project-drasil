import { faCircleCheck, faCircleXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { useBlocker } from 'react-router';
import { useMe } from '../../../data/useMe';
import { useGameStore } from '../../../state/gameStore';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { FILLED } from './end/RematchButton';
import { useGameSession } from './useGameRelay';

/**
 * Leave confirmation on `/game/:gameId` (human 2026-11-08, #105 / #106, ADR-070): while a seated
 * player's game has no result, every in-app navigation to another path (page-bar back, links,
 * browser back) is held by `useBlocker` and asks "Do you want to leave this game?" — Yes lets it
 * through (leaving a running game is a loss, `forfeit` `left`), No stays. Once the game has a
 * result navigation is free (the end screen's Leave included). Spectators are never asked. No
 * native `beforeunload` prompt: a reload must stay free (it reconnects the seat). The dialog is
 * styled like the finishing-blow answer (filled No / Yes, 48 px apart).
 */
export function LeaveGameGuard() {
  const seated = useGameSession((s) => s.status === 'playing' && !s.spectator);
  const unresolved = useGameStore((s) => s.result === null);
  // A live ban (ADR-083) sends the user to the banned login screen: never held.
  const banned = useMe().data?.banned === true;
  const guarded = seated && unresolved && !banned;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      guarded && currentLocation.pathname !== nextLocation.pathname,
  );
  const titleId = useId();
  const open = blocker.state === 'blocked';
  const stay = () => {
    if (blocker.state === 'blocked') blocker.reset();
  };
  return (
    <GlassDialog
      open={open}
      onClose={stay}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Leave game?
        </h2>
      }
    >
      <div data-testid="leave-game-dialog" className="flex flex-col gap-4 p-2">
        <p className="text-sm text-white/85">Do you want to leave this game?</p>
        <div className="flex justify-center gap-12">
          <GlassButton
            blur={false}
            size="sm"
            className={FILLED.red}
            icon={<FontAwesomeIcon icon={faCircleXmark} />}
            onClick={stay}
          >
            No
          </GlassButton>
          <GlassButton
            blur={false}
            size="sm"
            className={FILLED.green}
            icon={<FontAwesomeIcon icon={faCircleCheck} />}
            onClick={() => {
              if (blocker.state === 'blocked') blocker.proceed();
            }}
          >
            Yes
          </GlassButton>
        </div>
      </div>
    </GlassDialog>
  );
}
