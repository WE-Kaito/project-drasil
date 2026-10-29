import { FALLBACK_CARD_NUMBER, canAddCard, type Card, type CardIndex } from '@drasil/shared';
import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { readDraft, writeDraft } from '../../../../data/deckDraft';
import type { ViewDeck } from '../../../../data/useDeck';
import { draftOf, useDeckEditor, type DeckEditorState } from '../../../../state/deckEditorStore';
import { PageBar } from '../../shell/PageBar';
import { DeckIoButton } from '../io/DeckIoButton';
import { DeckView } from '../view/DeckView';
import { CardSearchPanel } from './CardSearchPanel';
import { DeckAssetsRow } from './DeckAssetsRow';
import { DeckNameInput } from './DeckNameInput';
import { DeleteDeckButton } from './DeleteDeckButton';
import { SaveDeckButton } from './SaveDeckButton';
import { playSfx } from '../../../../sound/sfx';

export type DeckEditorProps =
  | { mode: 'new'; index: CardIndex; deck?: undefined }
  | { mode: 'edit'; index: CardIndex; deck: ViewDeck };

const DRAFT_FIELDS = [
  'name',
  'main',
  'egg',
  'coverCardNumber',
  'mainSleeveId',
  'eggSleeveId',
] as const satisfies readonly (keyof DeckEditorState)[];

/** Last id in the main deck (else egg deck) that is not in the card list (the fallback stack). */
function lastUnknownId(state: DeckEditorState, index: CardIndex): string | undefined {
  const unknown = (id: string) => !index.byId.has(id);
  return state.main.findLast(unknown) ?? state.egg.findLast(unknown);
}

/**
 * Deck editor for `/decks/new` and own decks (old Deckbuilder): name in the page bar, Save (and
 * Delete in edit mode) on the right, the deck window with +/− per stack, and the third column with
 * cover/sleeve pickers, card search and results. State lives in `useDeckEditor`, filled on mount
 * and reset on unmount; on `/decks/new` it is mirrored into the draft in `localStorage`.
 */
export function DeckEditor(props: DeckEditorProps) {
  const { mode, index } = props;
  const key = mode === 'new' ? 'new' : props.deck.id;
  const ready = useDeckEditor((state) => state.key === key);
  const { main, egg } = useDeckEditor(
    useShallow((state) => ({ main: state.main, egg: state.egg })),
  );

  useEffect(() => {
    const store = useDeckEditor.getState();
    if (props.mode === 'new') store.startNew(readDraft());
    else store.load(props.deck);
    return () => useDeckEditor.getState().reset();
    // Load once per deck: refetches after a save must not overwrite the edited state.
  }, [key]);

  useEffect(() => {
    if (mode !== 'new') return;
    return useDeckEditor.subscribe((state, prev) => {
      if (state.key !== 'new') return;
      if (DRAFT_FIELDS.some((field) => state[field] !== prev[field])) writeDraft(draftOf(state));
    });
  }, [mode]);

  const editing = {
    canAdd: (card: Card) =>
      card.cardNumber !== FALLBACK_CARD_NUMBER && canAddCard({ main, egg }, card, index).ok,
    onAdd: (card: Card) => {
      playSfx('place-card');
      useDeckEditor.getState().add(card, index);
    },
    onRemove: (stackKey: string) => {
      playSfx('trash-card');
      const state = useDeckEditor.getState();
      const id = stackKey === FALLBACK_CARD_NUMBER ? lastUnknownId(state, index) : stackKey;
      if (id !== undefined) state.removeOne(id, index);
    },
  };

  return (
    <>
      <PageBar to="/decks" center={<DeckNameInput />}>
        <DeckIoButton mode="edit" index={index} />
        <SaveDeckButton mode={mode} index={index} />
        {mode === 'edit' && <DeleteDeckButton id={props.deck.id} />}
      </PageBar>
      {ready && (
        <DeckView
          main={main}
          egg={egg}
          index={index}
          editing={editing}
          aside={
            <>
              <DeckAssetsRow index={index} />
              <CardSearchPanel index={index} />
            </>
          }
        />
      )}
    </>
  );
}
