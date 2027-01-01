import type { AdminCustomCardDto } from '@drasil/shared';
import { faCheck, faRotateLeft, faTrash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type ReactNode } from 'react';
import { useModerateCustomCard } from '../../../data/admin';
import { apiAssetUrl } from '../../../data/useCards';
import { GlassButton } from '../../atoms/GlassButton';
import { CardDetails } from '../cards/CardDetails';
import { UserCredit } from '../customCard/UserCredit';
import { FILLED } from '../game/end/RematchButton';

const date = (iso: string) => new Date(iso).toLocaleString();

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-white/55">{label}</dt>
      <dd className="min-w-0 break-words text-white/90">{children}</dd>
    </>
  );
}

/**
 * One uploaded custom card under review (ADR-091, human 2026-12-31): the rendered image (served by
 * our API, never the remote art) large enough to read, with owner, dates and the art URL as a link
 * below, and the card details text beside it. `columns`: both columns scroll on their own (the
 * page's pane); otherwise they follow the surrounding scroll area (the dialog) and stack on phones.
 */
export function UploadReview({
  card,
  nameId,
  columns,
}: {
  card: AdminCustomCardDto;
  nameId: string;
  columns: boolean;
}) {
  const image = apiAssetUrl(card.card.imgUrl);
  return (
    <div
      data-testid="admin-upload-review"
      data-number={card.number}
      data-columns={columns}
      className="group/review flex gap-4 max-sm:flex-col data-[columns=true]:h-full data-[columns=true]:p-3"
    >
      <div className="flex shrink-0 flex-col gap-3 group-data-[columns=true]/review:scrollbar-none group-data-[columns=true]/review:overflow-y-auto sm:w-64 xl:w-88">
        <a
          href={image}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open the image of ${card.number}`}
          className="block rounded-[10px] outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-inset"
        >
          <img
            src={image}
            alt={`${card.number} ${card.card.name}`}
            className="aspect-[63/88] w-full rounded-[10px] bg-black/30 object-contain"
          />
        </a>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <Fact label="Uploaded by">
            {card.owner.displayName} <span className="text-white/55">({card.owner.discordId})</span>
          </Fact>
          <Fact label="Created">{date(card.createdAt)}</Fact>
          {card.updatedAt !== card.createdAt && <Fact label="Updated">{date(card.updatedAt)}</Fact>}
          {card.approved && card.approvedAt && (
            <Fact label="Approved">
              {date(card.approvedAt)}
              {card.approvedBy ? ` by ${card.approvedBy}` : ''}
            </Fact>
          )}
          <Fact label="Art URL">
            {card.artUrl ? (
              <a
                href={card.artUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                data-testid="admin-upload-art-url"
                className="break-all text-sky-300 underline-offset-2 hover:underline"
              >
                {card.artUrl}
              </a>
            ) : (
              'None'
            )}
          </Fact>
        </dl>
      </div>
      <div
        data-testid="admin-upload-details"
        className="min-w-0 flex-1 group-data-[columns=true]/review:scrollbar-none group-data-[columns=true]/review:overflow-y-auto"
      >
        <CardDetails
          card={card.card}
          nameId={nameId}
          illustratorSuffix={<UserCredit name={card.owner.displayName} />}
        />
      </div>
    </div>
  );
}

/**
 * Approve / Revoke / Delete of the card under review (Delete asks first, inline) with the text of
 * a failed action. Mount it with the card's number as `key`, so question and text never carry over
 * to another card.
 */
export function UploadActions({
  card,
  onChanged,
}: {
  card: AdminCustomCardDto;
  /** After success: the new approval, null = deleted. */
  onChanged: (approved: boolean | null) => void;
}) {
  const moderate = useModerateCustomCard();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = (approved: boolean | null, failureText: string) => {
    setFailure(null);
    moderate.mutate(
      { number: card.number, approved },
      {
        onSuccess: () => onChanged(approved),
        onError: () => setFailure(failureText),
        onSettled: () => setConfirmDelete(false),
      },
    );
  };
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <p
        role="status"
        data-testid="admin-upload-failure"
        className="mr-auto text-sm text-rose-300 empty:hidden"
      >
        {failure}
      </p>
      {confirmDelete ? (
        <>
          <span className="text-sm text-rose-200">Delete {card.number}?</span>
          <GlassButton type="button" size="sm" blur={false} onClick={() => setConfirmDelete(false)}>
            Cancel
          </GlassButton>
          <GlassButton
            type="button"
            size="sm"
            blur={false}
            data-testid="admin-upload-delete-confirm"
            disabled={moderate.isPending}
            onClick={() => run(null, `${card.number} could not be deleted.`)}
            className={FILLED.red}
          >
            Delete
          </GlassButton>
        </>
      ) : (
        <>
          <GlassButton
            type="button"
            size="sm"
            blur={false}
            data-testid="admin-upload-delete"
            disabled={moderate.isPending}
            onClick={() => setConfirmDelete(true)}
            className="text-rose-200"
          >
            <FontAwesomeIcon icon={faTrash} className="mr-1.5" />
            Delete
          </GlassButton>
          {card.approved ? (
            <GlassButton
              type="button"
              size="sm"
              blur={false}
              data-testid="admin-upload-revoke"
              disabled={moderate.isPending}
              onClick={() => run(false, `${card.number} could not be revoked.`)}
              className={FILLED.yellow}
            >
              <FontAwesomeIcon icon={faRotateLeft} className="mr-1.5" />
              Revoke
            </GlassButton>
          ) : (
            <GlassButton
              type="button"
              size="sm"
              blur={false}
              data-testid="admin-upload-approve"
              disabled={moderate.isPending}
              onClick={() => run(true, `${card.number} could not be approved.`)}
              className={FILLED.green}
            >
              <FontAwesomeIcon icon={faCheck} className="mr-1.5" />
              Approve
            </GlassButton>
          )}
        </>
      )}
    </div>
  );
}
