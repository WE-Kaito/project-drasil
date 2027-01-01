import { useId, useState } from 'react';
import { GlassTile } from '../../atoms/GlassTile';
import { GlassDropdown } from '../../molecules/GlassDropdown';
import { SearchButton } from '../../molecules/SearchButton';
import { defaultDeck, deckPlaceholder, useDeckChoices } from './deckChoices';
import { LobbyDeckCard } from './LobbyDeckCard';
import { LobbyDeckDialog } from './LobbyDeckDialog';
import { StarterInfoCard } from './StarterInfoCard';
import { StarterMatchupsDialog } from './StarterMatchupsDialog';
import {
  QUICK_PLAY_MODES,
  cancelSearch,
  readQuickPlayPrefs,
  searchBlocker,
  startSearch,
  useQuickPlayStore,
  writeQuickPlayPrefs,
  type QuickPlayPrefs,
} from './quickPlayStore';

/** The Mode select's options: the five formats with their description (human 2026-11-09). */
const MODE_GROUPS = [{ label: 'Mode', options: QUICK_PLAY_MODES }];

/**
 * `/game` Quick Play card (layout: human 2026-11-04, restyled 2026-11-08, one column 2026-11-09):
 * the board fields' underlay (`GlassTile` neutral, tint only, no backdrop blur) with one centred
 * column inside, spread top to bottom (`justify-between`): the glowing headline and the Mode
 * select (the Create room card's dropdown with descriptions) at the top, the deck block in the
 * middle (the glassy deck select bar on top of the `/decks` deck tile, whose LIST action opens the
 * deck window in a dialog), the Find Game pill at the bottom (no status area; human 2026-11-09). `GameLobbyPage` puts it beside the Create room card (stacked below `md`).
 * One glass layer: neither the tile, the deck frame nor the select bar has a backdrop filter; the
 * frame and bar are gradient surfaces on the tile, the dropdown popovers (portals) the only blur.
 * The search itself lives in `quickPlayStore`; while it runs, deck and mode are locked. Last
 * mode and deck are remembered per user. "Starter Matchups" searches without a deck (human
 * 2026-11-07, ADR-066): the deck block is hidden then and the Starter Matchups card takes its
 * place at the same size (human 2026-11-08); its "Possible Games" opens the matchups dialog. The
 * players pick their decks in the game room.
 */
export function PlayView({ userId }: { userId: string }) {
  const [prefs, setPrefs] = useState<QuickPlayPrefs>(() => readQuickPlayPrefs(userId));
  // Decks not allowed in the selected mode are marked "(not <Format>)" and disabled, like the
  // custom room's deck select (human 2026-11-09).
  // Custom cards never play in Quick Play (ADR-091): no mode allows them.
  const choices = useDeckChoices(prefs.format);
  const status = useQuickPlayStore((s) => s.status);
  const error = useQuickPlayStore((s) => s.error);
  // Inputs lock from the join request on; "searching" (stop icon, spinner) only once the server
  // accepted the join (legacy).
  const locked = status !== 'idle';
  const searching = status === 'searching';
  const hintId = useId();
  const [viewing, setViewing] = useState(false);
  const [aboutStarter, setAboutStarter] = useState(false);
  const starterMode = prefs.format === 'starter';

  const { all } = choices;
  // The remembered deck stays selected when it is not allowed in the chosen mode (marked in the
  // select; the pill's blocker names it); without one: the first own deck allowed in the mode,
  // else the first allowed starter.
  const deck = all.find((o) => o.key === prefs.deckKey) ?? defaultDeck(choices, null);
  const decksPending = choices.pending;
  const decksFailed = choices.failed;
  const blocker = decksPending ? null : searchBlocker(prefs.format, deck);
  /** Why the pill can't start (or the last search error): tooltip + screen-reader text only. */
  const notice = locked ? null : (error ?? blocker);

  const update = (next: Partial<QuickPlayPrefs>) => {
    const merged = { ...prefs, ...next };
    setPrefs(merged);
    writeQuickPlayPrefs(userId, merged);
  };

  return (
    <>
      {/* Stretched by the page's grid row to the Create room card's height. */}
      <GlassTile tone="neutral" data-testid="quick-play-column" className="h-full">
        <section
          aria-label="Quick Play"
          data-testid="quick-play-body"
          className="flex h-full flex-col items-center justify-between gap-3 px-4 py-4"
        >
          {/* Top: headline and Mode select. */}
          <div data-testid="quick-play-head" className="flex w-full flex-col items-center gap-3">
            <h2 className="text-center font-frutiger text-lg leading-5 font-bold text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)]">
              Quick Play
            </h2>
            {/* The Create room card's format control (human 2026-11-09): the glass dropdown with
                each mode's one-line description, the selected mode's description below. */}
            <div className="flex w-full max-w-64 flex-col gap-1">
              <GlassDropdown
                label="Mode"
                groups={MODE_GROUPS}
                value={prefs.format}
                disabled={locked}
                onChange={(value) => {
                  const mode = QUICK_PLAY_MODES.find((f) => f.value === value);
                  if (mode) update({ format: mode.value });
                }}
                className="w-full"
              />
              <p
                data-testid="quick-play-mode-help"
                className="px-1 text-center text-xs text-white/60"
              >
                {QUICK_PLAY_MODES.find((f) => f.value === prefs.format)?.description}
              </p>
            </div>
          </div>
          {/* Middle: the deck block (human 2026-11-09). Starter Matchups: no deck to pick; the
              info card takes the deck block's place at its exact size (human 2026-11-08). */}
          <section
            aria-label="Starter Matchups"
            data-testid="starter-column"
            hidden={!starterMode}
            className="flex flex-col items-center"
          >
            <StarterInfoCard onInfo={() => setAboutStarter(true)} />
          </section>
          <section
            aria-label="Deck"
            data-testid="deck-column"
            hidden={starterMode}
            className="flex flex-col items-center gap-3"
          >
            <LobbyDeckCard
              deck={deck?.dto}
              select={{
                value: deck?.key ?? '',
                onChange: (key) => update({ deckKey: key }),
                disabled: locked || decksPending || all.length === 0,
                placeholder: deckPlaceholder(decksPending, all.length),
                groups: choices.groups,
              }}
              onView={() => setViewing(true)}
            />
            {decksFailed && (
              <p role="alert" className="text-sm text-red-200">
                Decks are unavailable right now.
              </p>
            )}
          </section>
          {/* Bottom: the Find Game pill. No visible status area (human 2026-11-09): the search
              state shows on the pill itself (Cancel + spinner); a blocker or error is the pill's
              tooltip and is announced to screen readers. */}
          <div data-testid="quick-play-action" className="flex flex-col items-center">
            <SearchButton
              searching={searching}
              disabled={
                status === 'joining' ||
                status === 'matched' ||
                (!locked && ((decksPending && prefs.format !== 'starter') || blocker !== null))
              }
              aria-busy={status === 'joining' || undefined}
              aria-describedby={notice ? hintId : undefined}
              title={notice ?? undefined}
              onClick={() => {
                if (searching) cancelSearch();
                else if (deck || prefs.format === 'starter') startSearch(deck, prefs.format);
              }}
            />
            <p id={hintId} role={error && !locked ? 'alert' : undefined} className="sr-only">
              {notice}
            </p>
          </div>
        </section>
      </GlassTile>

      {/* Top-layer dialogs, kept outside the panels' backdrop filters. */}
      <LobbyDeckDialog deck={deck?.dto ?? null} open={viewing} onClose={() => setViewing(false)} />
      <StarterMatchupsDialog open={aboutStarter} onClose={() => setAboutStarter(false)} />
    </>
  );
}
