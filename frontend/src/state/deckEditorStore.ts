import {
  EMPTY_DRAFT,
  addCard,
  hasCoverCard,
  reconcileCover,
  removeFromDeck,
  type Card,
  type CardIndex,
  type DeckDraft,
} from '@drasil/shared';
import { create } from 'zustand';
import type { ViewDeck } from '../data/useDeck';

/**
 * The deck being edited on `/decks/new` (`mode: 'new'`) or `/decks/:id` of an own deck (`'edit'`).
 * Page-local: the editor fills it on mount and resets it on unmount (ADR-035). Lists hold unique
 * card numbers, one per copy, newest first (old `addCardToDeck` order).
 */
export interface DeckEditorState {
  /** What is loaded: `'new'`, a deck id, or `null` before the editor mounted. */
  key: string | null;
  mode: 'new' | 'edit';
  /** Deck id in edit mode. */
  id: string | null;
  name: string;
  main: readonly string[];
  egg: readonly string[];
  /** Chosen cover image code; `null` in new mode until chosen (default cover on save). */
  coverCardNumber: string | null;
  mainSleeveId: string;
  eggSleeveId: string;
  /** Changed since load or the last successful save. */
  dirty: boolean;
}

interface DeckEditorActions {
  startNew(draft?: DeckDraft | null): void;
  load(deck: ViewDeck): void;
  /** Adds one copy when the deck rules allow it (`canAddCard`); otherwise nothing changes. */
  add(card: Card, index: CardIndex): void;
  /**
   * Removes one copy (main deck first, then egg deck). When that removed the last card showing the
   * cover, the cover becomes the default cover (`reconcileCover`).
   */
  removeOne(id: string, index: CardIndex): void;
  setName(name: string): void;
  /**
   * Import: replaces both lists (and the name when given), marks dirty. A cover whose card left the
   * deck becomes the default cover, as on removal.
   */
  replaceLists(lists: { main: string[]; egg: string[] }, index: CardIndex): void;
  setCover(coverCardNumber: string): void;
  setMainSleeve(id: string): void;
  setEggSleeve(id: string): void;
  markSaved(): void;
  reset(): void;
}

const INITIAL: DeckEditorState = {
  key: null,
  mode: 'new',
  id: null,
  ...EMPTY_DRAFT,
  dirty: false,
};

export const useDeckEditor = create<DeckEditorState & DeckEditorActions>()((set) => ({
  ...INITIAL,
  startNew: (draft) => set({ ...INITIAL, ...(draft ?? EMPTY_DRAFT), key: 'new', mode: 'new' }),
  load: (deck) =>
    set({
      ...INITIAL,
      key: deck.id,
      mode: 'edit',
      id: deck.id,
      name: deck.name,
      main: deck.main,
      egg: deck.egg,
      coverCardNumber: deck.coverCardNumber,
      mainSleeveId: deck.mainSleeveId,
      eggSleeveId: deck.eggSleeveId,
    }),
  add: (card, index) =>
    set((state) => {
      const next = addCard({ main: state.main, egg: state.egg }, card, index);
      return next.main === state.main && next.egg === state.egg ? state : { ...next, dirty: true };
    }),
  removeOne: (id, index) =>
    set((state) => {
      const next = removeFromDeck({ main: state.main, egg: state.egg }, id);
      if (next.main === state.main && next.egg === state.egg) return state;
      const cover = state.coverCardNumber;
      // Only a removal that takes the cover's card out replaces it; a cover no deck card shows
      // (e.g. an image-only variant) is left alone.
      const coverCardNumber =
        cover !== null && hasCoverCard(state, cover, index)
          ? reconcileCover({ ...next, coverCardNumber: cover }, index)
          : cover;
      return { ...next, coverCardNumber, dirty: true };
    }),
  setName: (name) => set({ name, dirty: true }),
  replaceLists: ({ main, egg }, index) =>
    set((state) => {
      const cover = state.coverCardNumber;
      const coverCardNumber =
        cover !== null && hasCoverCard(state, cover, index)
          ? reconcileCover({ main, egg, coverCardNumber: cover }, index)
          : cover;
      return { main, egg, coverCardNumber, dirty: true };
    }),
  setCover: (coverCardNumber) => set({ coverCardNumber, dirty: true }),
  setMainSleeve: (mainSleeveId) => set({ mainSleeveId, dirty: true }),
  setEggSleeve: (eggSleeveId) => set({ eggSleeveId, dirty: true }),
  markSaved: () => set({ dirty: false }),
  reset: () => set(INITIAL),
}));

/** The persisted draft fields of the current state. */
export const draftOf = (state: DeckEditorState): DeckDraft => ({
  name: state.name,
  main: [...state.main],
  egg: [...state.egg],
  coverCardNumber: state.coverCardNumber,
  mainSleeveId: state.mainSleeveId,
  eggSleeveId: state.eggSleeveId,
});
