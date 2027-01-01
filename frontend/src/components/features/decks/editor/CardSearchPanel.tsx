import {
  EMPTY_FILTER,
  RESULT_LIMIT,
  filterCards,
  isFilterEmpty,
  searchTraits,
  type CardFilter,
  type CardIndex,
} from '@drasil/shared';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { useSearchIndex } from '../../../../data/useCards';
import { useDeckEditor } from '../../../../state/deckEditorStore';
import { LoadingView } from '../../../molecules/LoadingView';
import { GlassWindow } from '../../../organisms/GlassWindow';
import { CardSearchForm } from './CardSearchForm';
import { SearchResults } from './SearchResults';
import { playSfx } from '../../../../sound/sfx';

/**
 * Old empty state, no text: Gatchmon alone before the first filter and at 2000+ results; with a
 * cross above it when a filter found nothing.
 */
function NothingToShow({ nothingFound }: { nothingFound: boolean }) {
  return (
    <div
      data-testid="search-empty"
      data-nothing-found={nothingFound}
      className="grid flex-1 place-items-center py-6"
    >
      <div className="flex flex-col items-center gap-2 text-neutral-300">
        {nothingFound && (
          <FontAwesomeIcon
            icon={faXmark}
            data-testid="nothing-found"
            className="text-[28px]"
            aria-hidden
          />
        )}
        <img
          src="/images/gatchmon.png"
          alt=""
          width={100}
          height={120}
          className="h-[120px] w-[100px]"
        />
      </div>
    </div>
  );
}

const NO_TRAITS: readonly string[] = [];

/**
 * Card search and results of the editor column. The filter applied by the form lives here; the
 * results are filtered from the shared search index in one pass (ADR-035). No results are shown
 * before the first filter and at 2000 or more matches (old FetchedCards).
 */
export function CardSearchPanel({ index }: { index: CardIndex }) {
  const search = useSearchIndex();
  const [filter, setFilter] = useState<CardFilter>(EMPTY_FILTER);
  const traits = search.data ? searchTraits(search.data) : NO_TRAITS;
  const results = search.data && !isFilterEmpty(filter) ? filterCards(search.data, filter) : null;
  const shown = results && results.length > 0 && results.length < RESULT_LIMIT ? results : null;

  return (
    <>
      <GlassWindow data-testid="search-window" className="shrink-0">
        <CardSearchForm traits={traits} onApply={setFilter} />
      </GlassWindow>
      {/* Padding-free flex item, so it shares the height evenly with the deck section (md..xl). */}
      <div className="flex min-h-0 flex-1 flex-col max-xl:order-2 max-md:flex-none">
        <GlassWindow data-testid="results-window" className="min-h-0 flex-1">
          {/* No title bar; the count is announced to screen readers only. */}
          <p role="status" data-testid="results-count" className="sr-only">
            {shown ? `${shown.length} results` : results?.length === 0 ? 'No results' : ''}
          </p>
          {search.isPending ? (
            <LoadingView fill={false} label="Loading cards…" />
          ) : shown ? (
            <SearchResults
              cards={shown}
              byId={index.byId}
              onAdd={(card) => {
                // Legacy: the place sound plays even when the add is rejected.
                playSfx('place-card');
                useDeckEditor.getState().add(card, index);
              }}
            />
          ) : (
            <NothingToShow nothingFound={results?.length === 0} />
          )}
        </GlassWindow>
      </div>
    </>
  );
}
