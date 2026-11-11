import {
  BROWSE_PAGE_SIZE,
  BROWSE_PAGE_SIZE_MOBILE,
  EMPTY_BROWSE_FILTER,
  browsePageCount,
  isUnfilteredBrowse,
  type DeckBrowseFilter,
} from '@drasil/shared';
import { faScroll } from '@fortawesome/free-solid-svg-icons';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useBrowseDecks } from '../../../../data/publicDecks';
import { useMe } from '../../../../data/useMe';
import { playSfx } from '../../../../sound/sfx';
import { useMediaQuery } from '../../../../state/useMediaQuery';
import { GlassPanel } from '../../../atoms/GlassPanel';
import { LoadingView } from '../../../molecules/LoadingView';
import { Pagination } from '../../../molecules/Pagination';
import { DeckPanel } from '../DeckPanel';
import { DeckVoteButton } from '../DeckTileButtons';
import { BrowseBar } from './BrowseBar';

/** The mobile width of the tokens' glass rule: 10 results per page there, 20 above. */
const MOBILE_QUERY = '(max-width: 767px)';

/**
 * `/decks?view=browse` (ADR-082): the filter bar, one page of published decks (every user's, blocks
 * hidden, most upvotes first, ties newest created first) and the pagination below. Filters and
 * page are plain state (not in the URL); a filter change goes back to page 1. A tile's scroll
 * button opens the deck read-only (`/decks/:id`, with the import / add path); the thumbs-up toggles
 * my vote.
 */
export function BrowseDecksView({ onError }: { onError: (retry: () => void) => ReactNode }) {
  const [filter, setFilter] = useState<DeckBrowseFilter>(EMPTY_BROWSE_FILTER);
  const [page, setPage] = useState(1);
  const pageSize = useMediaQuery(MOBILE_QUERY) ? BROWSE_PAGE_SIZE_MOBILE : BROWSE_PAGE_SIZE;
  const browse = useBrowseDecks({ filter, page, pageSize });
  const { data: me } = useMe();
  const myId = me && !me.banned ? me.id : null;
  const navigate = useNavigate();
  const pages = browse.data ? browsePageCount(browse.data.total, pageSize) : 1;
  // A smaller page size (rotate to mobile) or fewer results may leave the page past the end.
  const shownPage = Math.min(page, pages);
  if (shownPage !== page && browse.data) setPage(shownPage);

  return (
    // One grid of 286 px deck columns (as many as fit, centred): the bar and everything else span
    // all columns, the bar 235 px narrower than them,
    // centred (human 2026-11-11).
    <div className="grid grid-cols-[repeat(auto-fill,286px)] justify-center gap-4 *:col-span-full">
      <BrowseBar
        // 235 px narrower than the results, centred (human 2026-11-11); on mobile (one 286 px
        // column) as wide as the column.
        className="justify-self-center md:w-[calc(100%-235px)]"
        filter={filter}
        onChange={(next) => {
          setFilter(next);
          setPage(1);
        }}
      />
      {browse.isError ? (
        onError(() => void browse.refetch())
      ) : browse.isPending ? (
        <LoadingView label="Loading decks…" />
      ) : browse.data.items.length === 0 ? (
        <GlassPanel tone="neutral" className="mx-auto w-fit rounded-2xl">
          <p role="status" className="p-4 text-sm text-neutral-200">
            {/* No filter set: nothing is published at all (human 2026-11-11). */}
            {isUnfilteredBrowse(filter)
              ? 'No decks have been published yet.'
              : 'No published decks match these filters.'}
          </p>
        </GlassPanel>
      ) : (
        <>
          <section
            aria-label="Published decks"
            aria-busy={browse.isPlaceholderData}
            data-testid="browse-results"
            className="grid grid-cols-subgrid gap-4 transition-opacity aria-busy:opacity-60"
          >
            {browse.data.items.map((deck) => (
              <DeckPanel
                key={deck.id}
                name={deck.name}
                owner={deck.ownerName}
                main={deck.main}
                egg={deck.egg}
                coverCardNumber={deck.coverCardNumber}
                mainSleeveId={deck.mainSleeveId}
                eggSleeveId={deck.eggSleeveId}
                statistics={deck.statistics}
                allowedFormats={deck.allowedFormats}
                action={{
                  placement: 'edge',
                  text: 'SEE',
                  label: `See ${deck.name}`,
                  icon: faScroll,
                  onClick: () => {
                    // Legacy deck panel: opening a deck played the draw sound.
                    playSfx('draw-card');
                    void navigate(`/decks/${deck.id}`);
                  },
                }}
                corner={
                  <DeckVoteButton
                    id={deck.id}
                    name={deck.name}
                    votes={deck.votes}
                    votedByMe={deck.votedByMe}
                    own={deck.ownerId === myId}
                  />
                }
              />
            ))}
          </section>
          <Pagination
            page={shownPage}
            pages={pages}
            onChange={(next) => {
              setPage(next);
              window.scrollTo({ top: 0 });
            }}
            label="Browse pagination"
          />
        </>
      )}
    </div>
  );
}
