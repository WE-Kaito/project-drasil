import {
  normalizeEffectText,
  normalizeEffectTexts,
  type Card,
  type CustomCardDto,
} from '@drasil/shared';
import { create } from 'zustand';
import {
  normalizeMarkup,
  sampleCard,
  setSection,
  withCardType,
  type CreatorCardType,
  type SectionId,
  type TextField,
} from './customCardModel';

/**
 * Creator-only view state next to the `Card` (no field for it in the card data): art position /
 * zoom. The art itself is `card.imgUrl` only (no local files, human 2026-11-16).
 */
export interface ArtView {
  /** Art offset in % of the card size. */
  x: number;
  y: number;
  /** Art zoom in %. */
  scale: number;
}

export const DEFAULT_ART: ArtView = { x: 0, y: 0, scale: 100 };

interface CustomCardState {
  card: Card;
  art: ArtView;
  /**
   * The saved card this draft edits (`CUSTOM-001`, ADR-091); null: a new card (Save creates one).
   * `card.uniqueCardNumber` / `cardNumber` follow it (the placeholder while null).
   */
  number: string | null;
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
  /** Before a save: every effect text tidied. */
  tidyTexts: () => void;
  setOverflow: (fields: readonly TextField[]) => void;
  setType: (type: CreatorCardType) => void;
  setSection: (id: SectionId, on: boolean) => void;
  setArt: (patch: Partial<ArtView>) => void;
  reset: (type: CreatorCardType) => void;
  /** Opens a saved card for editing (its art URL back in `imgUrl`). */
  load: (saved: CustomCardDto) => void;
  /** The draft now is the saved card `number` (after its first save). */
  setNumber: (number: string) => void;
}

const numbered = (card: Card, number: string): Card => ({
  ...card,
  uniqueCardNumber: number,
  cardNumber: number,
});

/** The creator's draft. Module scope: the draft survives leaving and re-entering the page. */
export const useCustomCardStore = create<CustomCardState>()((set, get) => ({
  card: sampleCard('Digimon'),
  art: DEFAULT_ART,
  number: null,
  overflow: [],
  update: (patch) => set({ card: { ...get().card, ...patch } }),
  setText: (field, value) => set({ card: { ...get().card, [field]: normalizeMarkup(value) } }),
  tidyText: (field) => {
    const text = get().card[field];
    if (text === null || normalizeEffectText(text) === text) return;
    set({ card: { ...get().card, [field]: normalizeEffectText(text) } });
  },
  tidyTexts: () => set({ card: normalizeEffectTexts(get().card) }),
  setOverflow: (overflow) => set({ overflow }),
  setType: (type) => set({ card: withCardType(get().card, type) }),
  setSection: (id, on) => set({ card: setSection(get().card, id, on) }),
  setArt: (patch) => set({ art: { ...get().art, ...patch } }),
  reset: (type) => set({ card: sampleCard(type), art: DEFAULT_ART, number: null }),
  load: (saved) =>
    set({
      card: numbered({ ...saved.card, imgUrl: saved.artUrl ?? '' }, saved.number),
      art: { ...saved.art },
      number: saved.number,
    }),
  setNumber: (number) => set({ card: numbered(get().card, number), number }),
}));
