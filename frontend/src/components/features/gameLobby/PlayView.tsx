import { deckReadiness, type DeckDto, type StarterDeckDto } from '@drasil/shared';
import { faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { useMyDecks } from '../../../data/useMyDecks';
import { useStarterDecks } from '../../../data/useStarterDecks';
import { GlassTile } from '../../atoms/GlassTile';
import { type GlassDropdownOption } from '../../molecules/GlassDropdown';
import { PillRadio } from '../../molecules/PillRadio';
import { SearchButton } from '../../molecules/SearchButton';
import { LobbyDeckCard } from './LobbyDeckCard';
import { LobbyDeckDialog } from './LobbyDeckDialog';
import { StarterInfoCard } from './StarterInfoCard';
import { StarterMatchupsDialog } from './StarterMatchupsDialog';
import {
  QUICK_PLAY_FORMATS,
  cancelSearch,
  readQuickPlayPrefs,
  searchBlocker,
  startSearch,
  useQuickPlayStore,
  writeQuickPlayPrefs,
  type QuickPlayDeck,
  type QuickPlayPrefs,
} from './quickPlayStore';

interface DeckOption extends QuickPlayDeck {
  dto: DeckDto | StarterDeckDto;
  /** Like the test board's select: an incomplete deck cannot be chosen. */
  playable: boolean;
}

function toOption(kind: 'mine' | 'starter', dto: DeckDto | StarterDeckDto): DeckOption {
  return {
    key: `${kind}:${dto.id}`,
    kind,
    name: dto.name,
    main: dto.main,
    egg: dto.egg,
    mainSleeveId: dto.mainSleeveId,
    eggSleeveId: dto.eggSleeveId,
    dto,
    playable: deckReadiness(dto.main, dto.egg) !== 'incomplete',
  };
}

const STATUS_TEXT: Record<ReturnType<typeof useQuickPlayStore.getState>['status'], string> = {
  idle: '',
  joining: 'Joining the queue…',
  searching: 'Searching for players…',
  matched: 'Opponent found!',
};

const toItem = (o: DeckOption): GlassDropdownOption => ({
  value: o.key,
  label: o.playable ? o.name : `${o.name} (incomplete)`,
  disabled: !o.playable,
});

/**
 * `/game` Play view (layout: human 2026-11-04, columns swapped and card restyled 2026-11-08): the
 * Quick Play card first (left / top) on the board fields' underlay (`GlassTile` neutral), one
 * centred column inside: the glowing headline, the mode pills (a radiogroup), the play pill and a
 * fixed-height status area; then the deck block at the same height (no card around it: the
 * glassy deck select bar on top of the `/decks` deck tile, whose "View deck" action opens the
 * deck window in a dialog). Two columns from `md`, stacked below.
 * The search itself lives in `quickPlayStore`; while it runs, deck and mode are locked. Last
 * mode and deck are remembered per user. "Starter Matchups" searches without a deck (human
 * 2026-11-07, ADR-066): the deck block is hidden then and the Starter Matchups card takes its
 * place at the same size (human 2026-11-08); its "Possible Games" opens the matchups dialog. The
 * players pick their decks in the game room.
 */
export function PlayView({ userId }: { userId: string }) {
  const myDecks = useMyDecks();
  const starters = useStarterDecks();
  const status = useQuickPlayStore((s) => s.status);
  const queueCount = useQuickPlayStore((s) => s.queueCount);
  const error = useQuickPlayStore((s) => s.error);
  // Inputs lock from the join request on; "searching" (stop icon, spinner) only once the server
  // accepted the join (legacy).
  const locked = status !== 'idle';
  const searching = status === 'searching';
  const [prefs, setPrefs] = useState<QuickPlayPrefs>(() => readQuickPlayPrefs(userId));
  const hintId = useId();
  const [viewing, setViewing] = useState(false);
  const [aboutStarter, setAboutStarter] = useState(false);
  const starterMode = prefs.format === 'starter';

  const mine = (myDecks.data ?? []).map((d) => toOption('mine', d));
  const starter = (starters.data ?? []).map((d) => toOption('starter', d));
  const all = [...mine, ...starter];
  const remembered = all.find((o) => o.key === prefs.deckKey && o.playable);
  // Default: the remembered deck, else the first own deck that may play Standard, else the first
  // playable own deck, else the first starter.
  const deck =
    remembered ??
    mine.find((o) => searchBlocker('standard', o) === null) ??
    mine.find((o) => o.playable) ??
    starter.find((o) => o.playable);
  const decksPending = myDecks.isPending || starters.isPending;
  const decksFailed = myDecks.isError && starters.isError;
  const blocker = decksPending ? null : searchBlocker(prefs.format, deck);

  const update = (next: Partial<QuickPlayPrefs>) => {
    const merged = { ...prefs, ...next };
    setPrefs(merged);
    writeQuickPlayPrefs(userId, merged);
  };

  return (
    <div className="grid w-full gap-4 md:grid-cols-2" data-testid="play-view">
      {/* Stretched by the grid row to the deck block's height. The board fields' underlay
          (`GlassTile` neutral, human 2026-11-08). */}
      <GlassTile tone="neutral" data-testid="quick-play-column" className="h-full">
        {/* One centred column: headline, mode pills, play pill, the status area (reserved height,
            so the pill never moves). */}
        <section
          aria-label="Quick Play"
          data-testid="quick-play-body"
          className="flex h-full min-h-[200px] flex-col items-center justify-center gap-3 px-4 py-3"
        >
          <h2 className="text-center font-frutiger text-lg leading-5 font-bold text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)]">
            Quick Play
          </h2>
          <fieldset className="min-w-0">
            <legend className="sr-only">Mode</legend>
            <div
              role="radiogroup"
              aria-label="Mode"
              className="flex flex-wrap justify-center gap-2"
            >
              {QUICK_PLAY_FORMATS.map((format) => (
                <PillRadio
                  key={format.value}
                  name="quick-play-format"
                  value={format.value}
                  label={format.label}
                  disabled={locked}
                  checked={prefs.format === format.value}
                  onChange={() => update({ format: format.value })}
                />
              ))}
            </div>
          </fieldset>
          <div className="flex flex-col items-center gap-1">
            <SearchButton
              searching={searching}
              disabled={
                status === 'joining' ||
                status === 'matched' ||
                (!locked && ((decksPending && prefs.format !== 'starter') || blocker !== null))
              }
              aria-busy={status === 'joining' || undefined}
              aria-describedby={blocker && !locked ? hintId : undefined}
              onClick={() => {
                if (searching) cancelSearch();
                else if (deck || prefs.format === 'starter') startSearch(deck, prefs.format);
              }}
            />
            {/* Three lines reserved: the pill never moves. */}
            <div
              data-testid="quick-play-status"
              className="flex h-[39px] w-full flex-col items-center justify-start text-center text-xs leading-[13px]"
            >
              <p role="status" className="text-neutral-200">
                {STATUS_TEXT[status]}
              </p>
              {searching && queueCount !== null && (
                // Legacy "👤n": players in this format's queue, self included.
                <p
                  data-testid="queue-count"
                  aria-label={`${queueCount} searching`}
                  className="text-neutral-300"
                >
                  <FontAwesomeIcon icon={faUser} aria-hidden className="mr-1 text-xs" />
                  {queueCount}
                </p>
              )}
              {!locked && error && (
                <p role="alert" className="text-red-200">
                  {error}
                </p>
              )}
              {!locked && blocker && (
                <p id={hintId} className="text-amber-200/90">
                  {blocker}
                </p>
              )}
            </div>
          </div>
        </section>
      </GlassTile>

      {/* Starter Matchups: no deck to pick; the info card takes the deck block's place at its
          exact size (human 2026-11-08). */}
      <section
        aria-label="Starter Matchups"
        data-testid="starter-column"
        hidden={!starterMode}
        className="flex flex-col items-center justify-center"
      >
        <StarterInfoCard onInfo={() => setAboutStarter(true)} />
      </section>
      <section
        aria-label="Deck"
        data-testid="deck-column"
        hidden={starterMode}
        className="flex flex-col items-center justify-center gap-3"
      >
        <LobbyDeckCard
          deck={deck?.dto}
          select={{
            value: deck?.key ?? '',
            onChange: (key) => update({ deckKey: key }),
            disabled: locked || decksPending || all.length === 0,
            placeholder: decksPending
              ? 'Loading decks…'
              : all.length > 0
                ? 'Pick a deck'
                : 'No decks',
            groups: [
              ...(mine.length > 0 ? [{ label: 'My decks', options: mine.map(toItem) }] : []),
              ...(starter.length > 0
                ? [{ label: 'Starter decks', options: starter.map(toItem) }]
                : []),
            ],
          }}
          onView={() => setViewing(true)}
        />
        {decksFailed && (
          <p role="alert" className="text-sm text-red-200">
            Decks are unavailable right now.
          </p>
        )}
      </section>

      {/* Top-layer dialogs, kept outside the panels' backdrop filters. */}
      <LobbyDeckDialog deck={deck?.dto ?? null} open={viewing} onClose={() => setViewing(false)} />
      <StarterMatchupsDialog open={aboutStarter} onClose={() => setAboutStarter(false)} />
    </div>
  );
}
