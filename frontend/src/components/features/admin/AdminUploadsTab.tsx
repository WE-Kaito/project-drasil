import type { AdminCustomCardDto, AdminCustomCardFilter } from '@drasil/shared';
import { faCheck, faRotateLeft, faTrash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, useState } from 'react';
import { useAdminCustomCards, useModerateCustomCard } from '../../../data/admin';
import { apiAssetUrl } from '../../../data/useCards';
import { useInfiniteSentinel } from '../../../hooks/useInfiniteSentinel';
import { SectionTitle } from '../../molecules/UserRow';

const FILTERS: readonly { value: AdminCustomCardFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
];

const date = (iso: string) => new Date(iso).toLocaleString();

const action =
  'flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-semibold outline-none hover:bg-white/10 focus-visible:ring-1 focus-visible:ring-sky-300 disabled:cursor-default disabled:opacity-50 max-sm:h-9';

/**
 * One uploaded custom card (ADR-091): the rendered image (served by our API, never the remote
 * art), number, name, owner, created / updated, the art URL as a link, and Approve / Revoke /
 * Delete (Delete asks first, inline).
 */
function UploadRow({
  card,
  onStatus,
}: {
  card: AdminCustomCardDto;
  onStatus: (text: string | null) => void;
}) {
  const moderate = useModerateCustomCard();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const run = (approved: boolean | null, failure: string) => {
    onStatus(null);
    moderate.mutate(
      { number: card.number, approved },
      { onError: () => onStatus(failure), onSettled: () => setConfirmDelete(false) },
    );
  };
  return (
    <li
      data-testid="admin-upload-row"
      data-approved={card.approved}
      data-number={card.number}
      className="flex gap-2 border-b border-white/5 px-1 py-1.5 last:border-b-0"
    >
      <a
        href={apiAssetUrl(card.card.imgUrl)}
        target="_blank"
        rel="noopener noreferrer"
        className="shrink-0"
        aria-label={`Open the image of ${card.number}`}
      >
        <img
          src={apiAssetUrl(card.card.imgUrl)}
          alt={`${card.number} ${card.card.name}`}
          loading="lazy"
          decoding="async"
          className="aspect-[63/88] w-20 rounded-[3px] bg-black/30 object-cover"
        />
      </a>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs text-white/80">
        <p className="flex items-baseline gap-1.5">
          <span className="font-semibold text-white">{card.number}</span>
          <span
            data-testid="admin-upload-status"
            data-approved={card.approved}
            className="rounded px-1 text-[10px] font-semibold tracking-[1px] uppercase text-amber-200 data-[approved=true]:text-emerald-300"
          >
            {card.approved ? 'Approved' : 'Pending'}
          </span>
        </p>
        <p className="truncate text-white">{card.card.name}</p>
        <p className="truncate">
          by <span className="text-white">{card.owner.displayName}</span>{' '}
          <span className="text-white/45">({card.owner.discordId})</span>
        </p>
        <p className="text-white/55">Created {date(card.createdAt)}</p>
        {card.updatedAt !== card.createdAt && (
          <p className="text-white/55">Updated {date(card.updatedAt)}</p>
        )}
        {card.approved && card.approvedAt && (
          <p className="text-white/55">
            Approved {date(card.approvedAt)}
            {card.approvedBy ? ` by ${card.approvedBy}` : ''}
          </p>
        )}
        {card.artUrl ? (
          <a
            href={card.artUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            data-testid="admin-upload-art-url"
            className="truncate text-sky-300 underline-offset-2 hover:underline"
            title={card.artUrl}
          >
            {card.artUrl}
          </a>
        ) : (
          <p className="text-white/45">No art URL</p>
        )}
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {confirmDelete ? (
            <>
              <span className="text-rose-200">Delete {card.number}?</span>
              <button
                type="button"
                data-testid="admin-upload-delete-confirm"
                disabled={moderate.isPending}
                onClick={() => run(null, `${card.number} could not be deleted.`)}
                className={`${action} text-rose-300`}
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className={`${action} text-white/70`}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              {card.approved ? (
                <button
                  type="button"
                  data-testid="admin-upload-revoke"
                  disabled={moderate.isPending}
                  onClick={() => run(false, `${card.number} could not be revoked.`)}
                  className={`${action} text-amber-200`}
                >
                  <FontAwesomeIcon icon={faRotateLeft} />
                  Revoke
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="admin-upload-approve"
                  disabled={moderate.isPending}
                  onClick={() => run(true, `${card.number} could not be approved.`)}
                  className={`${action} text-emerald-300`}
                >
                  <FontAwesomeIcon icon={faCheck} />
                  Approve
                </button>
              )}
              <button
                type="button"
                data-testid="admin-upload-delete"
                disabled={moderate.isPending}
                onClick={() => setConfirmDelete(true)}
                className={`${action} text-rose-300`}
              >
                <FontAwesomeIcon icon={faTrash} />
                Delete
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

/** Uploads (ADR-091): every custom card, pending first; a status filter; infinite scroll. */
export function AdminUploadsTab({ onStatus }: { onStatus: (text: string | null) => void }) {
  const [filter, setFilter] = useState<AdminCustomCardFilter>('all');
  const query = useAdminCustomCards(filter);
  const scroller = useRef<HTMLUListElement>(null);
  const cards = query.data?.pages.flatMap((page) => page.cards) ?? [];
  const sentinel = useInfiniteSentinel(
    scroller,
    () => void query.fetchNextPage(),
    query.hasNextPage && !query.isFetchingNextPage,
  );
  return (
    <section aria-label="Custom card uploads" className="flex min-h-0 flex-col gap-1">
      <div className="flex items-center justify-between gap-2 pr-1">
        <SectionTitle>Custom cards</SectionTitle>
        <div role="group" aria-label="Status" className="flex gap-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-semibold text-white/55 outline-none hover:text-white focus-visible:ring-1 focus-visible:ring-sky-300 aria-pressed:bg-white/10 aria-pressed:text-amber-200"
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <ul
        ref={scroller}
        aria-label="Uploaded custom cards"
        aria-busy={query.isPending || query.isFetchingNextPage}
        data-testid="admin-uploads-list"
        className="flex max-h-[26rem] flex-col overflow-y-auto overscroll-contain"
      >
        {query.isPending && <li className="px-1.5 py-1 text-xs text-white/45">Loading…</li>}
        {query.isError && (
          <li className="px-1.5 py-1 text-xs text-rose-300">The list could not be loaded.</li>
        )}
        {!query.isPending && !query.isError && cards.length === 0 && (
          <li className="px-1.5 py-1 text-xs text-white/45">No custom cards.</li>
        )}
        {cards.map((card) => (
          <UploadRow key={card.number} card={card} onStatus={onStatus} />
        ))}
        {query.isFetchingNextPage && (
          <li className="px-1.5 py-1 text-xs text-white/45">Loading…</li>
        )}
        <li ref={sentinel} aria-hidden="true" className="h-px shrink-0" />
      </ul>
    </section>
  );
}
