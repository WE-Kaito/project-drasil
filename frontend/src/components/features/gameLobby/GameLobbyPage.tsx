import { faEye, faGamepad } from '@fortawesome/free-solid-svg-icons';
import { useEffect, useId } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMe } from '../../../data/useMe';
import { usePresenceStore } from '../../../state/presenceStore';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import type { LobbyClosedState } from '../game/GamePage';
import { SegmentedSwitch } from '../../molecules/SegmentedSwitch';
import { PageBar } from '../shell/PageBar';
import { CreateRoomSection } from './CreateRoomSection';
import { MatchCountdown } from './MatchCountdown';
import { PlayView } from './PlayView';
import { resetQuickPlay } from './quickPlayStore';
import { RoomList } from './RoomList';
import { SpectateView } from './SpectateView';

const CLOSED_TEXT = {
  kicked: 'You were removed from the lobby.',
  dissolved: 'The lobby was closed.',
} as const;

/**
 * Info after a custom room's lobby closed on me (ADR-078), from the navigation state `GamePage`
 * left: kicked by the leader, or the leader left. OK clears the state (a reload shows nothing).
 */
function LobbyClosedDialog() {
  const location = useLocation();
  const navigate = useNavigate();
  const titleId = useId();
  const reason = (location.state as Partial<LobbyClosedState> | null)?.lobbyClosed;
  const close = () => void navigate(`${location.pathname}${location.search}`, { replace: true });
  return (
    <GlassDialog
      open={reason === 'kicked' || reason === 'dissolved'}
      onClose={close}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Lobby
        </h2>
      }
    >
      <div data-testid="lobby-closed-dialog" className="flex flex-col items-center gap-4 p-2">
        <p className="text-sm text-white/85">{reason ? CLOSED_TEXT[reason] : ''}</p>
        <GlassButton blur={false} size="sm" onClick={close}>
          OK
        </GlassButton>
      </div>
    </GlassDialog>
  );
}

type View = 'play' | 'spectate';

/**
 * `/game`: the game lobby. The page bar's switch (`SegmentedSwitch`, as on `/decks`, ADR-062)
 * flips between Play (default, `/game`) and Spectate (`/game?view=spectate`, ADR-081: the running
 * games I may watch); `/game/:gameId` is the game itself (ADR-059). Leaving the page cancels
 * a running Quick Play search (the legacy lobby's socket was page-scoped as well) and ends a
 * match countdown; switching to Spectate keeps them. A match shows the blocking countdown, then
 * opens the game. Play: the Quick Play and custom-room cards side by side (stacked on mobile), the
 * live room list window below them at full width (ADR-078, human 2026-11-09); both views share one `max-w-screen-md` container (human 2026-11-09); a
 * custom room that closed on me (kicked, dissolved) leaves its reason in the navigation state,
 * shown here as a dialog.
 */
export function GameLobbyPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  // `watch`: the switch's former name (bookmarks).
  const view: View =
    params.get('view') === 'spectate' || params.get('view') === 'watch' ? 'spectate' : 'play';
  const meId = me && !me.banned ? me.id : null;
  // Seated in a running game (presence `inGame`, ADR-076): no new rooms from here.
  const inGame = usePresenceStore(
    (s) => meId !== null && s.users.some((u) => u.id === meId && u.inGame),
  );

  useEffect(() => resetQuickPlay, []);

  return (
    <>
      <PageBar title="Game">
        <SegmentedSwitch
          checked={view === 'spectate'}
          onCheckedChange={(spectate) => setParams(spectate ? { view: 'spectate' } : {})}
          offLabel="Play"
          onLabel="Spectate"
          offIcon={faGamepad}
          onIcon={faEye}
          compact
        />
      </PageBar>
      <main
        aria-label={view === 'spectate' ? 'Spectate' : 'Play'}
        // One container for both views: the Spectate window as wide as the Play cards (human
        // 2026-11-09).
        className="mx-auto flex w-full max-w-screen-md flex-col p-4"
      >
        {view === 'spectate' ? (
          <SpectateView disabled={inGame} />
        ) : (
          // AppShell renders pages only for a signed-in, unbanned user.
          meId && (
            <div className="flex flex-col gap-4">
              {/* Quick Play and Create room side by side, equal width and height (the grid row);
                  stacked below `md`, Quick Play first. The Open rooms window spans the full
                  width below them (human 2026-11-09). */}
              <div data-testid="play-cards" className="grid w-full gap-4 md:grid-cols-2">
                <PlayView userId={meId} />
                <CreateRoomSection userId={meId} disabled={inGame} />
              </div>
              <RoomList disabled={inGame} />
            </div>
          )
        )}
      </main>
      <MatchCountdown />
      <LobbyClosedDialog />
    </>
  );
}
