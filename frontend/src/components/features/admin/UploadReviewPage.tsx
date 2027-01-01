import type { AdminCustomCardDto, AdminCustomCardFilter } from '@drasil/shared';
import { faCircleCheck, faClock, faLayerGroup } from '@fortawesome/free-solid-svg-icons';
import { useId, useState } from 'react';
import { useAdminCustomCards } from '../../../data/admin';
import { useMediaQuery } from '../../../state/useMediaQuery';
import { GlassDialog } from '../../atoms/GlassDialog';
import { GlassPanel } from '../../atoms/GlassPanel';
import { SegmentedControl, type SegmentedOption } from '../../molecules/SegmentedControl';
import { PageBar } from '../shell/PageBar';
import { UploadList } from './UploadList';
import { UploadActions, UploadReview } from './UploadReview';
import { UploadStatus } from './UploadStatus';

/** Room for the list and the review side by side; else the review opens as a dialog. */
const WIDE_QUERY = '(min-width: 1024px) and (min-height: 600px)';

/**
 * /custom-card/review, admins only (ADR-091; human 2026-12-31, before: the "Uploads" tab of the
 * header's admin popover): the uploaded custom cards, pending first, with a status filter, and the
 * review of one card: image, details text, owner, dates, art URL, Approve / Revoke / Delete. Wide
 * windows show the list beside the review, smaller ones open the review as a dialog over the list
 * (like the card details elsewhere), so the list keeps its scroll position.
 */
export function UploadReviewPage() {
  const wide = useMediaQuery(WIDE_QUERY);
  const [filter, setFilter] = useState<AdminCustomCardFilter>('all');
  // undefined: nothing chosen yet; null: closed, or the reviewed card was deleted.
  const [chosen, setChosen] = useState<AdminCustomCardDto | null | undefined>(undefined);
  // Counts the picks: each one mounts a fresh dialog, which would else keep the scroll position of
  // the card before. Closing keeps the dialog, so the focus returns to the list's row.
  const [picks, setPicks] = useState(0);
  const query = useAdminCustomCards(filter);
  const listId = useId();
  const nameId = useId();
  const cards = query.data?.pages.flatMap((page) => page.cards) ?? [];

  // Beside the list the review starts with the first card. Stored, not derived: a reordered list
  // must not swap the card under the admin's cursor.
  if (wide && chosen === undefined && cards[0]) setChosen(cards[0]);

  // The list's version is the current one. A card that left the list (approved under "Pending")
  // stays under review as it was last known, so the admin sees the result and can take it back.
  const card = chosen ? (cards.find((c) => c.number === chosen.number) ?? chosen) : null;

  const actions = card && (
    <UploadActions
      key={card.number}
      card={card}
      onChanged={(approved) =>
        setChosen(
          approved === null ? null : { ...card, approved, approvedAt: null, approvedBy: null },
        )
      }
    />
  );

  const options: SegmentedOption<AdminCustomCardFilter>[] = [
    { value: 'all', label: 'All', icon: faLayerGroup, panelId: listId },
    { value: 'pending', label: 'Pending', icon: faClock, panelId: listId },
    { value: 'approved', label: 'Approved', icon: faCircleCheck, panelId: listId },
  ];

  return (
    <>
      <PageBar title="Card Review" />
      <main
        data-wide={wide}
        // wide: exactly the rest of the viewport below header and page bar (~130 px), the columns
        // scroll on their own
        className="mx-auto flex w-full max-w-screen-xl gap-4 p-4 max-sm:px-3 data-[wide=true]:h-[calc(100dvh-114px)]"
      >
        <GlassPanel
          glare={false}
          data-wide={wide}
          className="min-w-0 rounded-2xl data-[wide=true]:h-full data-[wide=true]:w-76 xl:data-[wide=true]:w-88 data-[wide=true]:shrink-0"
        >
          <div className="flex shrink-0 flex-col items-center gap-1.5 border-b border-white/10 p-2">
            <SegmentedControl
              label="Status"
              options={options}
              value={filter}
              onChange={(next) => {
                setFilter(next);
                setChosen(undefined);
              }}
            />
            {/* The API sends no totals: the loaded cards, with a "+" while there are more. */}
            {query.data && (
              <p data-testid="admin-uploads-count" className="text-xs text-white/60 tabular-nums">
                {cards.length}
                {query.hasNextPage ? '+' : ''} {cards.length === 1 ? 'card' : 'cards'}
              </p>
            )}
          </div>
          <UploadList
            id={listId}
            query={query}
            filter={filter}
            scrolls={wide}
            selected={card?.number ?? null}
            onSelect={(next) => {
              setChosen(next);
              setPicks(picks + 1);
            }}
          />
        </GlassPanel>
        {wide && (
          <GlassPanel
            glare={false}
            role="region"
            aria-label="Card under review"
            className="h-full min-w-0 flex-1 rounded-2xl"
          >
            {card ? (
              <>
                <div className="min-h-0 flex-1">
                  <UploadReview key={card.number} card={card} nameId={nameId} columns />
                </div>
                <div className="flex shrink-0 items-center gap-3 border-t border-white/10 px-3 py-2">
                  <span className="font-semibold text-white tabular-nums">{card.number}</span>
                  <UploadStatus approved={card.approved} />
                  <div className="min-w-0 flex-1">{actions}</div>
                </div>
              </>
            ) : (
              <p className="m-auto p-6 text-center text-sm text-white/60">
                {cards.length > 0 ? 'Choose a card to review it.' : 'No card to review.'}
              </p>
            )}
          </GlassPanel>
        )}
      </main>
      {!wide && (
        <GlassDialog
          key={picks}
          open={card !== null}
          onClose={() => setChosen(null)}
          labelledBy={nameId}
          tone="dark"
          size="lg"
          header={
            card && (
              <span className="flex items-center gap-2 pl-2">
                <span className="font-semibold text-white tabular-nums">{card.number}</span>
                <UploadStatus approved={card.approved} />
              </span>
            )
          }
          footer={actions}
        >
          {card && <UploadReview key={card.number} card={card} nameId={nameId} columns={false} />}
        </GlassDialog>
      )}
    </>
  );
}
