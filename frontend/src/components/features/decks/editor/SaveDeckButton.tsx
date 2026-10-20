import {
  DECK_NAME_MAX,
  MAX_EGG,
  MAX_MAIN,
  sortDeckIds,
  validateDeck,
  type CardIndex,
  type DeckIssue,
  type DeckWriteRequest,
} from '@drasil/shared';
import { faCheck, faFloppyDisk, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useShallow } from 'zustand/react/shallow';
import { clearDraft } from '../../../../data/deckDraft';
import { useCreateDeck, useUpdateDeck } from '../../../../data/useDeckMutations';
import { quotaReached, useDeckQuota } from '../../../../data/useDeckQuota';
import { useDeckEditor } from '../../../../state/deckEditorStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { Tooltip } from '../../../molecules/Tooltip';

const ISSUE_TEXT: Record<DeckIssue, string> = {
  name: `The name must not be blank (at most ${DECK_NAME_MAX} characters).`,
  main_size: `The main deck needs 1 to ${MAX_MAIN} cards.`,
  egg_size: `The egg deck holds at most ${MAX_EGG} cards.`,
};

/** Request body: lists in the old save order, cover only when chosen (server default otherwise). */
function requestBody(index: CardIndex): DeckWriteRequest {
  const state = useDeckEditor.getState();
  return {
    name: state.name,
    main: sortDeckIds(state.main, index),
    egg: sortDeckIds(state.egg, index),
    ...(state.coverCardNumber !== null && { coverCardNumber: state.coverCardNumber }),
    mainSleeveId: state.mainSleeveId,
    eggSleeveId: state.eggSleeveId,
  };
}

/**
 * Save icon button. New deck: `POST` (blocked at the deck quota), then the draft is cleared and
 * the page moves to the deck's editor (divergence #15). Own deck: `PUT` (divergence #21), then a
 * brief "Saved" check. Disabled while saving or when `validateDeck` fails; the tooltip says why.
 */
export function SaveDeckButton({ mode, index }: { mode: 'new' | 'edit'; index: CardIndex }) {
  const { name, main, egg, id } = useDeckEditor(
    useShallow((state) => ({ name: state.name, main: state.main, egg: state.egg, id: state.id })),
  );
  const quota = useDeckQuota();
  const create = useCreateDeck();
  const update = useUpdateDeck(id ?? '');
  const navigate = useNavigate();
  const [status, setStatus] = useState<'idle' | 'saved' | 'failed'>('idle');

  useEffect(() => {
    if (status !== 'saved') return;
    const timer = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  const issues = validateDeck({ name, main, egg });
  const full = mode === 'new' && quotaReached(quota.data);
  const pending = create.isPending || update.isPending;
  const blocked = pending
    ? 'Saving…'
    : issues[0]
      ? ISSUE_TEXT[issues[0]]
      : full
        ? `${quota.data!.count} / ${quota.data!.max} decks`
        : null;
  const label =
    blocked ?? (status === 'saved' ? 'Saved' : status === 'failed' ? 'Save failed' : 'Save deck');

  function save() {
    setStatus('idle');
    const body = requestBody(index);
    const onError = () => setStatus('failed');
    if (mode === 'new') {
      create.mutate(body, {
        onSuccess: (deck) => {
          clearDraft();
          void navigate(`/decks/${deck.id}`, { replace: true });
        },
        onError,
      });
    } else {
      update.mutate(body, {
        onSuccess: () => {
          useDeckEditor.getState().markSaved();
          setStatus('saved');
        },
        onError,
      });
    }
  }

  return (
    <Tooltip
      content={label}
      className="bg-black/80 text-sm text-[ghostwhite]"
      arrowColor="rgba(0,0,0,0.8)"
      triggerClassName="inline-flex rounded-full"
    >
      <GlassButton
        blur={false}
        size="icon"
        aria-label={label}
        data-testid="save-deck"
        data-status={status}
        disabled={blocked !== null}
        onClick={save}
        className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9"
      >
        <FontAwesomeIcon
          icon={
            status === 'saved'
              ? faCheck
              : status === 'failed'
                ? faTriangleExclamation
                : faFloppyDisk
          }
          className={status === 'failed' ? 'text-[#ffcf00]' : 'text-[aquamarine]'}
        />
      </GlassButton>
    </Tooltip>
  );
}
