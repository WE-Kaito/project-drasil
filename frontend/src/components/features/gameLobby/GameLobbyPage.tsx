import { faGamepad, faTv } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useMe } from '../../../data/useMe';
import { GlassPanel } from '../../atoms/GlassPanel';
import { SegmentedSwitch } from '../../molecules/SegmentedSwitch';
import { PageBar } from '../shell/PageBar';
import { MatchCountdown } from './MatchCountdown';
import { PlayView } from './PlayView';
import { resetQuickPlay } from './quickPlayStore';

type View = 'play' | 'watch';

/**
 * `/game`: the game lobby. The page bar's switch (`SegmentedSwitch`, as on `/decks`, ADR-062)
 * flips between Play (default, `/game`) and Watch (`/game?view=watch`); `/game/:gameId` is the game itself (ADR-059). Leaving the page cancels
 * a running Quick Play search (the legacy lobby's socket was page-scoped as well) and ends a
 * match countdown; switching to Watch keeps them. A match shows the blocking countdown, then
 * opens the game.
 */
export function GameLobbyPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'watch' ? 'watch' : 'play';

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
          me && !me.banned && <PlayView userId={me.id} />
        )}
      </main>
      <MatchCountdown />
    </>
  );
}
