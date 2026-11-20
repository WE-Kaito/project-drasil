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
import { GlassPanel } from '../../atoms/GlassPanel';
import { useCustomCardStore } from './customCardStore';

const smallButton = 'h-[27px] min-h-0 rounded-[4px] px-2 text-xs max-sm:min-h-0';

/** One saved card: thumbnail, number, name, status; open to edit, delete (asks first). */
function SavedCardRow({
  saved,
  editing,
  onError,
}: {
  saved: CustomCardDto;
  editing: boolean;
  onError: (text: string | null) => void;
}) {
  const load = useCustomCardStore((s) => s.load);
  const reset = useCustomCardStore((s) => s.reset);
  const remove = useDeleteCustomCard();
  const [confirm, setConfirm] = useState(false);
  return (
    <li
      data-testid="my-custom-card"
      data-number={saved.number}
      data-editing={editing}
      className="flex items-center gap-2.5 rounded-md px-1.5 py-1 data-[editing=true]:bg-white/10"
    >
      <img
        src={apiAssetUrl(saved.card.imgUrl)}
        alt=""
        loading="lazy"
        decoding="async"
        className="aspect-[63/88] w-11 shrink-0 rounded-[2px] bg-black/30 object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col text-xs">
        <span className="flex items-baseline gap-1.5">
          <span className="font-semibold text-white">{saved.number}</span>
          <span
            data-testid="my-custom-card-status"
            data-approved={saved.approved}
            className="text-[10px] font-semibold tracking-[1px] text-amber-200 uppercase data-[approved=true]:text-emerald-300"
          >
            {saved.approved ? 'Approved' : 'Pending'}
          </span>
        </span>
        <span className="truncate text-neutral-300">{saved.card.name}</span>
      </div>
      {confirm ? (
        <div className="flex shrink-0 items-center gap-1">
          <GlassButton
            type="button"
            size="sm"
            blur={false}
            data-testid="my-custom-card-delete-confirm"
            disabled={remove.isPending}
            onClick={() => {
              onError(null);
              remove.mutate(saved.number, {
                onSuccess: () => {
                  // The opened card is gone: the editor starts a new one.
                  if (editing) reset('Digimon');
                },
                onError: (error) => onError(customCardErrorText(error)),
                onSettled: () => setConfirm(false),
              });
            }}
            className={`${smallButton} text-rose-200`}
          >
            Delete {saved.number}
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
        <div className="flex shrink-0 items-center gap-1">
          <GlassButton
            type="button"
            size="sm"
            blur={false}
            aria-label={`Edit ${saved.number}`}
            data-testid="my-custom-card-edit"
            onClick={() => {
              load(saved);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={smallButton}
          >
            <FontAwesomeIcon icon={faPen} />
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
    </li>
  );
}

/**
 * "My custom cards" (ADR-091): the saved cards with their status (pending until an admin
 * approves; every edit makes it pending again) and the quota. Opening one loads it into the
 * editor (Save then replaces it); "New" in the Card panel starts a new card again.
 */
export function MyCustomCards() {
  const mine = useMyCustomCards();
  const number = useCustomCardStore((s) => s.number);
  const [error, setError] = useState<string | null>(null);
  const data = mine.data;
  return (
    <GlassPanel
      glare={false}
      className="flex flex-col gap-2 p-4 max-sm:p-3"
      aria-labelledby="cc-mine"
      data-testid="my-custom-cards"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2
          id="cc-mine"
          className="text-sm font-semibold tracking-[1px] text-neutral-200 uppercase"
        >
          My custom cards
        </h2>
        {data && (
          <span
            data-testid="my-custom-cards-quota"
            className="text-xs text-neutral-400 tabular-nums"
          >
            {data.count} / {data.max}
          </span>
        )}
      </div>
      {number && (
        <p data-testid="custom-card-editing" className="text-xs text-neutral-300">
          Editing <span className="font-semibold text-white">{number}</span>. Saving replaces it and
          it needs an admin's approval again.
        </p>
      )}
      {mine.isPending ? (
        <p className="text-xs text-neutral-400">Loading…</p>
      ) : mine.isError ? (
        <p className="text-xs text-rose-300">Your cards could not be loaded.</p>
      ) : data!.cards.length === 0 ? (
        <p className="text-xs text-neutral-400">
          No saved cards yet. Save a card to get its number (CUSTOM-001, …).
        </p>
      ) : (
        <ul aria-label="My custom cards" className="flex flex-col gap-0.5">
          {data!.cards.map((saved) => (
            <SavedCardRow
              key={saved.number}
              saved={saved}
              editing={saved.number === number}
              onError={setError}
            />
          ))}
        </ul>
      )}
      <p className="text-xs text-neutral-400">
        Saved cards can be used in decks and games once an admin approved them.
      </p>
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
    </GlassPanel>
  );
}
