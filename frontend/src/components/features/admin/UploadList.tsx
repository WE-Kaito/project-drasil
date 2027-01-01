import type { AdminCustomCardDto, AdminCustomCardFilter } from '@drasil/shared';
import { useRef } from 'react';
import type { useAdminCustomCards } from '../../../data/admin';
import { apiAssetUrl } from '../../../data/useCards';
import { useInfiniteSentinel } from '../../../hooks/useInfiniteSentinel';
import { GlassButton } from '../../atoms/GlassButton';
import { LoadingView } from '../../molecules/LoadingView';
import { UploadStatus } from './UploadStatus';

const EMPTY: Record<AdminCustomCardFilter, string> = {
  all: 'No custom cards.',
  pending: 'No cards are waiting for review.',
  approved: 'No approved cards.',
};

/** One uploaded card: our rendered image, number, state, name, owner; a click opens its review. */
function UploadRow({
  card,
  selected,
  onSelect,
}: {
  card: AdminCustomCardDto;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li data-testid="admin-upload-row" data-approved={card.approved} data-number={card.number}>
      <button
        type="button"
        aria-label={`Review ${card.number} ${card.card.name}`}
        aria-current={selected || undefined}
        data-approved={card.approved}
        onClick={onSelect}
        // pending cards carry an amber edge, so they stand out while scrolling
        className="flex w-full cursor-pointer items-center gap-3 rounded-md border-l-[3px] border-amber-300/80 p-1.5 pl-2 text-left outline-none hover:bg-white/5 focus-visible:ring-1 focus-visible:ring-sky-300 focus-visible:ring-inset aria-[current=true]:bg-white/12 data-[approved=true]:border-emerald-300/25"
      >
        <img
          src={apiAssetUrl(card.card.imgUrl)}
          alt=""
          loading="lazy"
          decoding="async"
          className="aspect-[63/88] w-14 shrink-0 rounded-[3px] bg-black/30 object-cover"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs text-white/60">
          <span className="flex items-center justify-between gap-2">
            <span className="font-semibold text-white/85 tabular-nums">{card.number}</span>
            <UploadStatus approved={card.approved} />
          </span>
          <span className="truncate text-sm font-medium text-white">{card.card.name}</span>
          <span className="truncate">by {card.owner.displayName}</span>
          <span className="tabular-nums">{new Date(card.createdAt).toLocaleDateString()}</span>
        </span>
      </button>
    </li>
  );
}

/**
 * The uploaded custom cards (ADR-091; server order: pending first), with infinite scrolling.
 * `scrolls`: the list is its own scroll area (beside the review); otherwise the page scrolls.
 */
export function UploadList({
  id,
  query,
  filter,
  scrolls,
  selected,
  onSelect,
}: {
  id: string;
  query: ReturnType<typeof useAdminCustomCards>;
  filter: AdminCustomCardFilter;
  scrolls: boolean;
  /** Number of the card under review. */
  selected: string | null;
  onSelect: (card: AdminCustomCardDto) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Never attached: the observer's root is then the viewport.
  const viewport = useRef<HTMLDivElement>(null);
  const cards = query.data?.pages.flatMap((page) => page.cards) ?? [];
  const sentinel = useInfiniteSentinel(
    scrolls ? scroller : viewport,
    () => void query.fetchNextPage(),
    // not after an error: the sentinel is still in view and would ask again and again
    query.hasNextPage && !query.isFetchingNextPage && !query.isError,
  );
  return (
    <div
      ref={scroller}
      id={id}
      role="tabpanel"
      aria-label="Uploaded custom cards"
      data-scrolls={scrolls}
      className="min-h-0 flex-1 p-1.5 data-[scrolls=true]:overflow-y-auto data-[scrolls=true]:overscroll-contain"
    >
      {query.isPending && <LoadingView size="sm" fill={false} label="Loading cards…" />}
      {query.data && !query.isError && cards.length === 0 && (
        <p
          data-testid="admin-uploads-empty"
          className="px-2 py-6 text-center text-sm text-white/60"
        >
          {EMPTY[filter]}
        </p>
      )}
      <ul
        aria-label="Uploaded custom cards"
        aria-busy={query.isPending || query.isFetchingNextPage}
        data-testid="admin-uploads-list"
        className="flex flex-col gap-1"
      >
        {cards.map((card) => (
          <UploadRow
            key={card.number}
            card={card}
            selected={card.number === selected}
            onSelect={() => onSelect(card)}
          />
        ))}
        <li ref={sentinel} aria-hidden="true" className="h-px shrink-0" />
      </ul>
      {query.isFetchingNextPage && (
        <p className="py-2 text-center text-xs text-white/60">Loading…</p>
      )}
      {query.isError && !query.isFetchingNextPage && (
        <div className="flex items-center justify-between gap-3 px-2 py-2">
          <p role="alert" className="text-sm text-rose-300">
            The list could not be loaded.
          </p>
          <GlassButton
            type="button"
            size="sm"
            blur={false}
            onClick={() =>
              void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
            }
          >
            Retry
          </GlassButton>
        </div>
      )}
    </div>
  );
}
