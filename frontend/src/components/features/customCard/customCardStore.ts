import {
  CUSTOM_CARD_COLORS_MAX,
  customCardArtRotation,
  normalizeEffectText,
  normalizeEffectTexts,
  type Card,
  type CustomCardArt,
  type CustomCardDto,
} from '@drasil/shared';
import { create } from 'zustand';
import {
  normalizeMarkup,
  sampleCard,
  setSection,
  type CreatorCardType,
  type SectionId,
  type TextField,
} from './customCardModel';

/**
 * Creator-only view state next to the `Card` (no field for it in the card data): art position /
 * zoom / rotation and the place of the small art crop. The art itself is `card.imgUrl` only (no local files, human 2026-11-16).
 */
export interface ArtView {
  /** Art offset in % of the card size. */
  x: number;
  y: number;
  /** Art zoom in %. */
  scale: number;
  /** Clockwise turn in whole degrees, -180 … 180. */
  rotation: number;
  /** The small art crop (inherited box, Link DP tab), moved in % of the image, -40 … 40. */
  cropX: number;
  cropY: number;
}

export const DEFAULT_ART: ArtView = { x: 0, y: 0, scale: 100, rotation: 0, cropX: 0, cropY: 0 };

/** One draft: what a new card, "Edit" and Undo swap as a whole. */
interface Draft {
  card: Card;
  art: ArtView;
  /**
   * The saved card this draft edits (`CUSTOM-001`, ADR-091); null: a new card (Save creates one).
   * `card.uniqueCardNumber` / `cardNumber` follow it (the placeholder while null).
   */
  number: string | null;
  /** Tells drafts apart: a save that finishes late must not touch the draft opened meanwhile. */
  id: number;
  /** Edits since the draft was opened, reset or saved; above 0 it holds unsaved work. */
  edits: number;
}

interface CustomCardState extends Draft {
  /**
   * The edited draft the last reset, type change, "New" or "Edit" replaced; the page offers to
   * bring it back (Undo). Null: nothing was lost.
   */
  discarded: Draft | null;
  /**
   * Fields whose text does not fit its place on the rendered card (reported by the preview's fit,
   * ADR-092): the editor shows a hint at each, Save is blocked while any is listed.
   */
  overflow: readonly TextField[];
  update: (patch: Partial<Card>) => void;
  /** Keystrokes: the raw text (blanks and empty lines allowed while typing). */
  setText: (field: TextField, value: string) => void;
  /** Blur: the field's text trimmed, empty lines dropped (`normalizeEffectText`). */
  tidyText: (field: TextField) => void;
  /**
   * Before a save: every effect text tidied, colours beyond the limit dropped (cards saved while
   * four were allowed).
   */
  tidy: () => void;
  setOverflow: (fields: readonly TextField[]) => void;
  setSection: (id: SectionId, on: boolean) => void;
  setArt: (patch: Partial<ArtView>) => void;
  /**
   * Back to the sample card of `type` (the Reset button and every type change, human 2026-12-31).
   * An opened saved card stays the one being edited: Save still replaces it.
   */
  reset: (type: CreatorCardType) => void;
  /** Starts a new card. */
  startNew: () => void;
  /** Opens a saved card for editing (its art URL back in `imgUrl`). */
  load: (saved: CustomCardDto) => void;
  /** Swaps the discarded draft back in. */
  undoDiscard: () => void;
  clearDiscarded: () => void;
  /** Draft `id` now is the saved card `number` (after its first save). */
  setNumber: (id: number, number: string) => void;
  /** Draft `id` was saved as it was after `edits` edits. */
  markSaved: (id: number, edits: number) => void;
  /** The saved card `number` was deleted: no draft may edit it any more. */
  forget: (number: string) => void;
}

/**
 * The art view as a save sends it (`CustomCardArt`): unturned art without a rotation, an unmoved
 * crop without its offsets.
 */
export const savedArt = ({ rotation, cropX, cropY, ...view }: ArtView): CustomCardArt => {
  const art: CustomCardArt = view;
  if (rotation !== 0) art.rotation = rotation;
  if (cropX !== 0) art.cropX = cropX;
  if (cropY !== 0) art.cropY = cropY;
  return art;
};

/** `card` under the card number `number`. */
export const withNumber = (card: Card, number: string): Card => ({
  ...card,
  uniqueCardNumber: number,
  cardNumber: number,
});

const draftOf = ({ card, art, number, id, edits }: Draft): Draft => ({
  card,
  art,
  number,
  id,
  edits,
});

/** What replacing the current draft leaves for Undo: it, when it holds edits, else what was there. */
const discardedBy = (state: CustomCardState) =>
  state.edits > 0 ? draftOf(state) : state.discarded;

const newDraft = (id: number) => ({
  card: sampleCard('Digimon'),
  art: DEFAULT_ART,
  number: null,
  id,
  edits: 0,
});

let lastId = 0;

/** The creator's draft. Module scope: the draft survives leaving and re-entering the page. */
export const useCustomCardStore = create<CustomCardState>()((set, get) => {
  const edit = (patch: { card?: Card; art?: ArtView }) => set({ ...patch, edits: get().edits + 1 });
  return {
    ...newDraft(lastId),
    discarded: null,
    overflow: [],
    update: (patch) => edit({ card: { ...get().card, ...patch } }),
    setText: (field, value) => edit({ card: { ...get().card, [field]: normalizeMarkup(value) } }),
    tidyText: (field) => {
      const text = get().card[field];
      if (text === null || normalizeEffectText(text) === text) return;
      set({ card: { ...get().card, [field]: normalizeEffectText(text) } });
    },
    tidy: () => {
      const card = normalizeEffectTexts(get().card);
      set({ card: { ...card, color: card.color.slice(0, CUSTOM_CARD_COLORS_MAX) } });
    },
    setOverflow: (overflow) => set({ overflow }),
    setSection: (id, on) => edit({ card: setSection(get().card, id, on) }),
    setArt: (patch) => edit({ art: { ...get().art, ...patch } }),
    reset: (type) => {
      const { number } = get();
      const card = sampleCard(type);
      set({
        discarded: discardedBy(get()),
        card: number ? withNumber(card, number) : card,
        art: DEFAULT_ART,
        edits: 0,
      });
    },
    startNew: () => set({ discarded: discardedBy(get()), ...newDraft(++lastId) }),
    load: (saved) =>
      set({
        discarded: discardedBy(get()),
        card: withNumber({ ...saved.card, imgUrl: saved.artUrl ?? '' }, saved.number),
        art: {
          ...DEFAULT_ART,
          ...saved.art,
          rotation: customCardArtRotation(saved.art.rotation),
        },
        number: saved.number,
        id: ++lastId,
        edits: 0,
      }),
    undoDiscard: () => {
      const { discarded } = get();
      if (discarded) set({ ...discarded, discarded: get().edits > 0 ? draftOf(get()) : null });
    },
    clearDiscarded: () => set({ discarded: null }),
    setNumber: (id, number) => {
      if (get().id === id) set({ card: withNumber(get().card, number), number });
      // The draft was put aside while its first save ran: Undo brings it back as the saved card.
      const { discarded } = get();
      if (discarded?.id === id)
        set({ discarded: { ...discarded, card: withNumber(discarded.card, number), number } });
    },
    markSaved: (id, edits) => {
      if (get().id === id) set({ edits: Math.max(0, get().edits - edits) });
    },
    forget: (number) => {
      if (get().discarded?.number === number) set({ discarded: null });
      if (get().number === number) set(newDraft(++lastId));
    },
  };
});
