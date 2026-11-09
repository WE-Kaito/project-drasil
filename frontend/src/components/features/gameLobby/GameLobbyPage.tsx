import { faGamepad, faTv } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useId } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMe } from '../../../data/useMe';
import { usePresenceStore } from '../../../state/presenceStore';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { GlassPanel } from '../../atoms/GlassPanel';
import type { LobbyClosedState } from '../game/GamePage';
import { SegmentedSwitch } from '../../molecules/SegmentedSwitch';
import { PageBar } from '../shell/PageBar';
import { CreateRoomSection } from './CreateRoomSection';
import { MatchCountdown } from './MatchCountdown';
import { PlayView } from './PlayView';
import { resetQuickPlay } from './quickPlayStore';
import { RoomList } from './RoomList';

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

type View = 'play' | 'watch';

/**
 * `/game`: the game lobby. The page bar's switch (`SegmentedSwitch`, as on `/decks`, ADR-062)
 * flips between Play (default, `/game`) and Watch (`/game?view=watch`); `/game/:gameId` is the game itself (ADR-059). Leaving the page cancels
 * a running Quick Play search (the legacy lobby's socket was page-scoped as well) and ends a
 * match countdown; switching to Watch keeps them. A match shows the blocking countdown, then
 * opens the game. Below Quick Play: the custom-room card and the live room list (ADR-078); a
 * custom room that closed on me (kicked, dissolved) leaves its reason in the navigation state,
 * shown here as a dialog.
 */
export function GameLobbyPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'watch' ? 'watch' : 'play';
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
          checked={view === 'watch'}
          onCheckedChange={(watch) => setParams(watch ? { view: 'watch' } : {})}
          offLabel="Play"
          onLabel="Watch"
          offIcon={faGamepad}
          onIcon={faTv}
          compact
        />
      </PageBar>
      <main
        aria-label={view === 'watch' ? 'Watch' : 'Play'}
        className="mx-auto w-full max-w-screen-md p-4"
      >
        {view === 'watch' ? (
          <GlassPanel>
            <div className="flex flex-col items-center gap-3 p-10 text-center">
              <FontAwesomeIcon icon={faTv} aria-hidden className="text-3xl text-sky-200/80" />
              <p className="text-lg font-semibold">Coming soon</p>
              <p className="text-sm text-neutral-300">Watching running games is not here yet.</p>
            </div>
          </GlassPanel>
        ) : (
          // AppShell renders pages only for a signed-in, unbanned user.
          meId && (
            <div className="flex flex-col gap-4">
              <PlayView userId={meId} />
              <CreateRoomSection userId={meId} disabled={inGame} />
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
