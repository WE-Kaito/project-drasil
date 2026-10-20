import { parseDraft, serializeDraft, type DeckDraft } from '@drasil/shared';

/** `localStorage` key of the unsaved new deck (`/decks/new` only, divergence #19). */
export const DECK_DRAFT_KEY = 'drasil.deckDraft';

// Storage may be unavailable (private mode, blocked site data): every access is best-effort.

export function readDraft(): DeckDraft | null {
  try {
    return parseDraft(localStorage.getItem(DECK_DRAFT_KEY));
  } catch {
    return null;
  }
}

export function writeDraft(draft: DeckDraft) {
  try {
    localStorage.setItem(DECK_DRAFT_KEY, serializeDraft(draft));
  } catch {
    // not persisted
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DECK_DRAFT_KEY);
  } catch {
    // nothing stored
  }
}
