import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { useDeleteDeck } from '../../../../data/useDeckMutations';
import { useDeckEditor } from '../../../../state/deckEditorStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassDialog } from '../../../atoms/GlassDialog';

/**
 * Delete icon button at the far right of the page bar; opens a confirmation dialog (divergence
 * #22: replaces the old two-click button, shown for every own deck). Confirm → `DELETE` → `/decks`.
 */
export function DeleteDeckButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const name = useDeckEditor((state) => state.name);
  const remove = useDeleteDeck(id);
  const navigate = useNavigate();
  const titleId = useId();

  return (
    <>
      <GlassButton
        blur={false}
        size="icon"
        aria-label="Delete deck"
        title="Delete deck"
        onClick={() => setOpen(true)}
        className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9"
      >
        <FontAwesomeIcon icon={faXmark} className="text-[lightcoral]" />
      </GlassButton>
      <GlassDialog
        open={open}
        onClose={() => setOpen(false)}
        labelledBy={titleId}
        header={
          <h2 id={titleId} className="pl-2 text-base font-semibold">
            {`Delete deck ${name.trim() || 'Deck'}?`}
          </h2>
        }
      >
        <div className="flex flex-col gap-4 px-1 pt-1">
          <p className="text-sm text-neutral-300">This cannot be undone.</p>
          {remove.isError && (
            <p role="alert" className="text-sm text-red-200">
              The deck could not be deleted. Try again.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <GlassButton size="sm" blur={false} onClick={() => setOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton
              size="sm"
              blur={false}
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => void navigate('/decks', { replace: true }),
                })
              }
              className="bg-[linear-gradient(to_bottom,rgba(220,20,60,0.45),rgba(120,0,35,0.7))]! text-[ghostwhite]"
            >
              Delete
            </GlassButton>
          </div>
        </div>
      </GlassDialog>
    </>
  );
}
