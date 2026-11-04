import { faGamepad, faTv } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useMe } from '../../../data/useMe';
import { GlassPanel } from '../../atoms/GlassPanel';
import { SegmentedControl, type SegmentedOption } from '../../molecules/SegmentedControl';
import { PageBar } from '../shell/PageBar';
import { PlayView } from './PlayView';
import { cancelSearch } from './quickPlayStore';

type View = 'play' | 'watch';

const PANEL_ID = 'game-lobby-panel';

const VIEWS: readonly SegmentedOption<View>[] = [
  { value: 'play', label: 'Play', icon: faGamepad, panelId: PANEL_ID },
  { value: 'watch', label: 'Watch', icon: faTv, panelId: PANEL_ID },
];

/**
 * `/game`: the game lobby. The page bar switches between Play (default, `/game`) and Watch
 * (`/game?view=watch`); `/game/:gameId` stays free for the game itself (ADR). Leaving the page
 * cancels a running Quick Play search (the legacy lobby's socket was page-scoped as well);
 * switching to Watch keeps it.
 */
export function GameLobbyPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'watch' ? 'watch' : 'play';

  useEffect(() => cancelSearch, []);

  return (
    <>
      <PageBar title="Game">
        <SegmentedControl
          label="Game view"
          options={VIEWS}
          value={view}
          onChange={(next) => setParams(next === 'watch' ? { view: 'watch' } : {})}
          compact
        />
      </PageBar>
      <main
        id={PANEL_ID}
        role="tabpanel"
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
    </>
  );
}
