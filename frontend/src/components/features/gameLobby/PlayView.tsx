import { deckReadiness, type DeckDto, type StarterDeckDto } from '@drasil/shared';
import { useId, useState } from 'react';
import { useMyDecks } from '../../../data/useMyDecks';
import { useStarterDecks } from '../../../data/useStarterDecks';
import { GlassPanel } from '../../atoms/GlassPanel';
import { GlassRadio } from '../../atoms/GlassRadio';
import { GlassDropdown, type GlassDropdownOption } from '../../molecules/GlassDropdown';
import { SearchButton } from '../../molecules/SearchButton';
import { DeckPanel } from '../decks/DeckPanel';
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

const toItem = (o: DeckOption): GlassDropdownOption => ({
  value: o.key,
  label: o.playable ? o.name : `${o.name} (incomplete)`,
  disabled: !o.playable,
});

/**
 * `/game` Play view: deck column (select + the deck's panel from `/decks`, read-only) and the
 * Quick Play card (format radios, the start / stop button). Two columns from `md`, stacked below.
 * The search itself lives in `quickPlayStore`; while it runs, deck and format are locked. Last
 * format and deck are remembered per user.
 */
export function PlayView({ userId }: { userId: string }) {
  const myDecks = useMyDecks();
  const starters = useStarterDecks();
  const status = useQuickPlayStore((s) => s.status);
  const searching = status !== 'idle';
  const [prefs, setPrefs] = useState<QuickPlayPrefs>(() => readQuickPlayPrefs(userId));
  const hintId = useId();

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
      <GlassPanel data-testid="deck-column">
        <section aria-label="Deck" className="flex flex-col items-center gap-4 p-5">
          <h2 className="self-start text-lg font-semibold">Deck</h2>
          <GlassDropdown
            label="Deck"
            value={deck?.key ?? ''}
            onChange={(key) => update({ deckKey: key })}
            disabled={searching || decksPending || all.length === 0}
            placeholder={
              decksPending ? 'Loading decks…' : all.length > 0 ? 'Pick a deck' : 'No decks'
            }
            groups={[
              ...(mine.length > 0 ? [{ label: 'My decks', options: mine.map(toItem) }] : []),
              ...(starter.length > 0
                ? [{ label: 'Starter decks', options: starter.map(toItem) }]
                : []),
            ]}
            className="w-full max-w-[286px]"
          />
          {decksFailed && (
            <p role="alert" className="text-sm text-red-200">
              Decks are unavailable right now.
            </p>
          )}
          {deck ? (
            <DeckPanel
              name={deck.dto.name}
              main={deck.dto.main}
              egg={deck.dto.egg}
              coverCardNumber={deck.dto.coverCardNumber}
              mainSleeveId={deck.dto.mainSleeveId}
              eggSleeveId={deck.dto.eggSleeveId}
              statistics={deck.dto.statistics}
            />
          ) : (
            // Holds the panel's 286×186 so the column does not jump when the decks arrive.
            <div
              aria-hidden
              className="box-content h-[180px] w-[280px] rounded-[12px] border border-dashed border-white/15 p-[3px]"
            />
          )}
        </section>
      </GlassPanel>

      <GlassPanel data-testid="quick-play-column">
        <section aria-label="Quick Play" className="flex h-full flex-col items-center gap-5 p-5">
          <h2 className="self-start text-lg font-semibold">Quick Play</h2>
          <fieldset disabled={searching} className="flex w-full flex-col gap-3">
            <legend className="mb-3 text-sm text-neutral-300">Format</legend>
            <div role="radiogroup" aria-label="Format" className="flex flex-wrap gap-x-6 gap-y-3">
              {QUICK_PLAY_FORMATS.map((format) => (
                <GlassRadio
                  key={format.value}
                  name="quick-play-format"
                  value={format.value}
                  label={format.label}
                  checked={prefs.format === format.value}
                  onChange={() => update({ format: format.value })}
                />
              ))}
            </div>
          </fieldset>
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-2">
            <SearchButton
              searching={searching}
              disabled={!searching && (decksPending || blocker !== null)}
              aria-describedby={blocker && !searching ? hintId : undefined}
              onClick={() => {
                if (searching) cancelSearch();
                else if (deck) startSearch(deck, prefs.format);
              }}
            />
            <div className="min-h-5 text-center text-sm">
              <p role="status" className="text-neutral-200">
                {searching ? 'Searching for players…' : ''}
              </p>
              {!searching && blocker && (
                <p id={hintId} className="text-amber-200/90">
                  {blocker}
                </p>
              )}
            </div>
          </div>
        </section>
      </GlassPanel>
    </div>
  );
}
