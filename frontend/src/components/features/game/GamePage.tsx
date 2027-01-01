import { faTv, faWifi } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { cn } from '@/lib/utils';
import { loadCardIndex } from '../../../data/useCards';
import { useMe } from '../../../data/useMe';
import { usePortraitPhone } from '../../../state/compact';
import { GlassPanel } from '../../atoms/GlassPanel';
import { PageBar } from '../shell/PageBar';
import { ThemeButton } from '../shell/ThemeButton';
import { SoundButton } from '../sound/SoundButton';
import { boardUi } from './boardUiStore';
import { Board } from './Board';
import { RotateScreen } from './RotateScreen';
import { RematchButton } from './end/RematchButton';
import { SurrenderButton } from './end/SurrenderButton';
import { useOnlineRematch } from './end/useEndControls';
import { DeckPickStage } from './deckPick/DeckPickStage';
import { InactivityStopwatch } from './inactivity/InactivityStopwatch';
import { LeaveGameGuard } from './LeaveGameGuard';
import { LobbyPageBar } from './lobby/LobbyPageBar';
import { LobbyStage } from './lobby/LobbyStage';
import { RpsStage } from './rps/RpsStage';
import { SpectatorCount, SwapPerspectiveButton } from './spectate/SpectatorControls';
import { PLAYER_NAME_FONT } from './zones/boardAvatar';
import { useBoardScene } from './useBoardScene';
import { useGameRelay, useGameSession, type GameError } from './useGameRelay';

const ERROR_TEXT: Record<GameError, string> = {
  not_found: 'This game does not exist or has already ended.',
  unauthenticated: 'Your session has ended. Sign in again to join the game.',
  cards: 'Card data is unavailable right now.',
  failed: 'Could not connect to the game. Try again in a moment.',
  closed: 'The game has ended or the connection to it was lost.',
  not_allowed: 'You cannot join this room.',
  password: 'Wrong room password.',
  full: 'This room is full and allows no spectators.',
};

/** `/game` navigation state after a custom room's lobby closed on me (ADR-078). */
export interface LobbyClosedState {
  lobbyClosed: 'kicked' | 'dissolved';
}

/**
 * `/game/:gameId`: an online game (ADR-060). The board is the `/playground` board, driven by the game
 * room through `useGameRelay().joinOnlineGame` (adapter → shared reducer → per-zone store),
 * after the rock-paper-scissors stage that decides the starting player (`RpsStage`, ADR-061);
 * Starter games pick their decks before that (`DeckPickStage`, ADR-066). The
 * matched users play their seats; anyone else watches read-only from seat 0's side. Unknown or
 * ended games show a message and a way back to the lobby. Leaving a running game asks first
 * (`LeaveGameGuard`, ADR-070). Custom rooms (ADR-078) show their lobby stage (`LobbyStage`, own
 * page bar with the room title) until the leader starts; when the leader removes me or leaves,
 * the page goes back to `/game`, which tells why.
 */
export function GamePage() {
  const { gameId = '' } = useParams();
  const { data: me } = useMe();
  const userId = me && !me.banned ? me.id : null;
  const queryClient = useQueryClient();
  const { joinOnlineGame, failGame, endGame } = useGameRelay();
  const status = useGameSession((s) => s.status);
  const error = useGameSession((s) => s.error);
  const portraitPhone = usePortraitPhone();
  // Starter games pick their decks first (ADR-066), then rock-paper-scissors (ADR-061); both
  // work in portrait too, so no rotate screen yet.
  const deckStage = useGameSession((s) => s.format === 'starter' && !s.deckPickDone);
  const rpsStage = useGameSession((s) => !s.rpsDone);
  // Only this page's room counts (bug 2026-11-11): before `joinOnlineGame` ran (card index still
  // loading) the session is idle, and on a switch from another room it is that room's for one
  // render; neither may show a board or a lobby, only "Joining the game…".
  const joined = useGameSession((s) => s.gameId === gameId);
  const lobby = useGameSession((s) =>
    s.gameId === gameId && s.lobby && !s.lobby.started ? s.lobby : null,
  );
  const lobbyClosed = useGameSession((s) => s.lobbyClosed);
  const navigate = useNavigate();
  // The playmat background only behind the board itself (or its rotate screen).
  useBoardScene(joined && status === 'playing' && !(lobby && userId) && !deckStage && !rpsStage);

  useEffect(() => {
    if (!lobbyClosed) return;
    const state: LobbyClosedState = { lobbyClosed };
    void navigate('/game', { replace: true, state });
  }, [lobbyClosed, navigate]);

  useEffect(() => {
    if (!gameId || !userId) return;
    let cancelled = false;
    loadCardIndex(queryClient).then(
      (index) => {
        if (!cancelled) joinOnlineGame(gameId, index, userId);
      },
      (cause: unknown) => {
        console.error('[game] card data unavailable', cause);
        if (!cancelled) failGame('cards');
      },
    );
    return () => {
      cancelled = true;
      endGame();
      boardUi.reset();
    };
  }, [gameId, userId, queryClient, joinOnlineGame, failGame, endGame]);

  return (
    <>
      {lobby && userId ? (
        <LobbyPageBar title={lobby.title} leader={lobby.leaderId === userId} />
      ) : (
        <GamePageBar />
      )}
      <LeaveGameGuard />
      {status === 'error' && error ? (
        <main className="mx-auto w-full max-w-screen-sm p-4 pt-8">
          <GlassPanel>
            <div role="alert" className="flex flex-col items-center gap-4 p-8 text-center">
              <p className="text-lg font-semibold">{ERROR_TEXT[error]}</p>
              <Link
                to="/game"
                className="rounded-full border border-white/20 px-4 py-2 text-sm text-sky-100 hover:border-white/40"
              >
                Back to the game lobby
              </Link>
            </div>
          </GlassPanel>
        </main>
      ) : (
        // Same frame as the test board (TestPage): viewport-high main, the board or the rotate
        // screen below 600 px width (from 600 px height).
        <main className="mx-auto flex h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] min-h-0 w-full max-w-[120rem] flex-none min-[1921px]:max-w-[160rem] flex-col overflow-y-auto overscroll-contain p-2 pt-4 sm:p-4 md:pt-2 md:pb-2 compact:h-dvh compact:overflow-clip compact:p-1">
          {lobby && userId ? (
            <LobbyStage lobby={lobby} meId={userId} />
          ) : !joined || status === 'connecting' ? (
            <p role="status" className="loose-label m-auto text-sm text-neutral-200">
              Joining the game…
            </p>
          ) : deckStage ? (
            <DeckPickStage />
          ) : rpsStage ? (
            <RpsStage />
          ) : portraitPhone ? (
            <RotateScreen />
          ) : (
            <Board />
          )}
        </main>
      )}
    </>
  );
}

/**
 * Pinned page bar: who plays whom, spectator / connection hints, the running inactivity countdown
 * (ADR-067), Surrender and Rematch? for the seated players (ADR-063), the spectator count with its
 * list for everyone and "Swap perspective" for spectators (ADR-081), the SFX toggle.
 */
function GamePageBar() {
  const rematch = useOnlineRematch();
  const { rematch: voteRematch } = useGameRelay();
  const spectator = useGameSession((s) => s.spectator);
  const bottom = useGameSession((s) => s.bottomName);
  const top = useGameSession((s) => s.topName);
  const topConnected = useGameSession((s) => s.topConnected);
  const reconnecting = useGameSession((s) => s.reconnecting);
  const playing = useGameSession((s) => s.status === 'playing');
  return (
    <PageBar
      title="Game"
      to="/game"
      pinned
      center={
        playing && bottom && top ? (
          <p
            data-testid="game-players"
            className={cn('truncate text-neutral-200', PLAYER_NAME_FONT)}
          >
            {bottom} <span className="text-neutral-400">vs</span> {top}
          </p>
        ) : undefined
      }
    >
      {spectator && (
        <span
          data-testid="spectator-badge"
          className="flex items-center gap-1 text-xs text-sky-200"
        >
          <FontAwesomeIcon icon={faTv} aria-hidden />
          <span className="max-sm:sr-only">Spectating</span>
        </span>
      )}
      {playing && reconnecting && (
        <span role="status" className="flex items-center gap-1 text-xs text-amber-200">
          <FontAwesomeIcon icon={faWifi} aria-hidden />
          <span className="max-sm:sr-only">Reconnecting…</span>
        </span>
      )}
      {playing && !reconnecting && !spectator && !topConnected && (
        <span role="status" className="text-xs text-amber-200 max-sm:sr-only">
          Opponent disconnected
        </span>
      )}
      <InactivityStopwatch placement="bar" />
      <SwapPerspectiveButton />
      <SpectatorCount />
      <SurrenderButton />
      {rematch.offered && (
        <RematchButton
          votes={rematch.votes}
          pressed={rematch.voted}
          disabled={rematch.disabled}
          compactLabel
          onClick={voteRematch}
        />
      )}
      <SoundButton className="size-9 max-sm:min-h-9 max-sm:min-w-9" />
      <ThemeButton className="size-9 max-sm:min-h-9 max-sm:min-w-9" />
    </PageBar>
  );
}
