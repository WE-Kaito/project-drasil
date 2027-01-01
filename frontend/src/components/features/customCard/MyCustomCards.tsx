import type { CustomCardDto } from '@drasil/shared';
import { faPen, faTrash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import {
  customCardErrorText,
  useDeleteCustomCard,
  useMyCustomCards,
} from '../../../data/customCards';
import { apiAssetUrl } from '../../../data/useCards';
import { GlassButton } from '../../atoms/GlassButton';
import { LoadingView } from '../../molecules/LoadingView';
import { NewTile } from '../../molecules/NewTile';
import { useCustomCardStore } from './customCardStore';

const smallButton = 'h-[27px] min-h-0 rounded-[4px] px-2 text-xs max-sm:min-h-9';

/** The deck tiles' size and surface, so the page reads like the decks list. */
const TILE =
  'box-content flex h-[180px] w-[280px] shrink-0 gap-3 rounded-[12px] border border-transparent p-[2px] bg-[linear-gradient(20deg,rgba(87,171,255,0.12)_0%,rgba(93,159,236,0.12)_70%,rgba(94,187,245,0.22)_100%)] shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4)]';

/** One saved card: image, number, status, name; "Edit" opens it, delete asks first. */
function SavedCardTile({
  saved,
  onOpen,
  onError,
}: {
  saved: CustomCardDto;
  onOpen: () => void;
  onError: (text: string | null) => void;
}) {
  const load = useCustomCardStore((s) => s.load);
  const forget = useCustomCardStore((s) => s.forget);
  const remove = useDeleteCustomCard();
  const [confirm, setConfirm] = useState(false);
  return (
    <li data-testid="my-custom-card" data-number={saved.number} className={TILE}>
      <img
        src={apiAssetUrl(saved.card.imgUrl)}
        alt=""
        loading="lazy"
        decoding="async"
        className="my-auto ml-2 aspect-[63/88] h-[164px] shrink-0 rounded-[4px] bg-black/30 object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1 py-2 pr-2 text-xs">
        <span className="font-semibold text-white">{saved.number}</span>
        <span
          data-testid="my-custom-card-status"
          data-approved={saved.approved}
          className="text-[10px] font-semibold tracking-[1px] text-amber-200 uppercase data-[approved=true]:text-emerald-300"
        >
          {saved.approved ? 'Approved' : 'Pending'}
        </span>
        <span className="line-clamp-3 text-sm break-words text-neutral-200">{saved.card.name}</span>
        <div className="mt-auto">
          {confirm ? (
            <div className="flex items-center gap-1.5">
              <GlassButton
                type="button"
                size="sm"
                blur={false}
                aria-label={`Confirm delete ${saved.number}`}
                data-testid="my-custom-card-delete-confirm"
                disabled={remove.isPending}
                onClick={() => {
                  onError(null);
                  remove.mutate(saved.number, {
                    // A draft that edits the card has nothing to save into any more.
                    onSuccess: () => forget(saved.number),
                    onError: (error) => onError(customCardErrorText(error)),
                    onSettled: () => setConfirm(false),
                  });
                }}
                className={`${smallButton} text-rose-200`}
              >
                Delete
              </GlassButton>
              <GlassButton
                type="button"
                size="sm"
                blur={false}
                onClick={() => setConfirm(false)}
                className={smallButton}
              >
                Cancel
              </GlassButton>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <GlassButton
                type="button"
                size="sm"
                blur={false}
                aria-label={`Edit ${saved.number}`}
                data-testid="my-custom-card-edit"
                onClick={() => {
                  load(saved);
                  onOpen();
                }}
                className={smallButton}
              >
                <FontAwesomeIcon icon={faPen} className="mr-1" />
                Edit
              </GlassButton>
              <GlassButton
                type="button"
                size="sm"
                blur={false}
                aria-label={`Delete ${saved.number}`}
                data-testid="my-custom-card-delete"
                onClick={() => setConfirm(true)}
                className={`${smallButton} text-rose-200`}
              >
                <FontAwesomeIcon icon={faTrash} />
              </GlassButton>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/** The edited draft that was left without saving: the way back into it. */
function DraftRow({ onOpen }: { onOpen: () => void }) {
  const unsaved = useCustomCardStore((s) => s.edits > 0);
  const name = useCustomCardStore((s) => s.card.name);
  const number = useCustomCardStore((s) => s.number);
  if (!unsaved) return null;
  return (
    <div
      data-testid="custom-card-draft"
      className="mx-auto flex max-w-full items-center gap-3 rounded-[12px] bg-black/40 px-4 py-2 text-sm text-neutral-200"
    >
      <span className="min-w-0 truncate">
        Unsaved changes: <span className="font-semibold text-white">{name || 'unnamed card'}</span>{' '}
        ({number ?? 'new card'})
      </span>
      <GlassButton type="button" size="sm" blur={false} onClick={onOpen} className={smallButton}>
        Continue
      </GlassButton>
    </div>
  );
}

/**
 * The list view of /custom-card (ADR-091; built like the decks list, human 2026-12-31): the own
 * cards with their status (pending until an admin approves; every edit makes it pending again),
 * the quota and, last, the tile that starts a new card. `onOpen` shows the editor.
 */
export function MyCustomCards({ onOpen }: { onOpen: () => void }) {
  const mine = useMyCustomCards();
  const startNew = useCustomCardStore((s) => s.startNew);
  const [error, setError] = useState<string | null>(null);
  const data = mine.data;
  return (
    <section
      aria-label="My custom cards"
      data-testid="my-custom-cards"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col items-center gap-1 text-center text-xs text-neutral-300">
        {data && (
          <p>
            <span data-testid="my-custom-cards-quota" className="tabular-nums">
              {data.count} / {data.max}
            </span>{' '}
            cards
          </p>
        )}
        <p>Saved cards can be used in decks and games once an admin approved them.</p>
        {mine.isError && (
          <p role="alert" className="text-rose-300">
            Your cards could not be loaded.
          </p>
        )}
        {error && (
          <p role="alert" className="text-rose-300">
            {error}
          </p>
        )}
      </div>
      <DraftRow onOpen={onOpen} />
      {mine.isPending ? (
        <LoadingView label="Loading cards…" />
      ) : (
        <ul aria-label="My custom cards" className="flex flex-wrap justify-center gap-4">
          {data?.cards.map((saved) => (
            <SavedCardTile key={saved.number} saved={saved} onOpen={onOpen} onError={setError} />
          ))}
          <li>
            <NewTile
              label="New custom card"
              noun="custom cards"
              quota={data}
              onClick={() => {
                startNew();
                onOpen();
              }}
            />
          </li>
        </ul>
      )}
    </section>
  );
}
