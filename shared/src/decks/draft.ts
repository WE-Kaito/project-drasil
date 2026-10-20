import {
  DEFAULT_EGG_SLEEVE_ID,
  DEFAULT_SLEEVE_ID,
  isEggSleeveId,
  isSleeveId,
} from '../data/sleeves';
import { DECK_NAME_MAX, MAX_EGG, MAX_MAIN, NEW_DECK_NAME } from './rules';

/**
 * Unsaved new deck, kept in `localStorage` on `/decks/new` only (divergence #19). Ids, not card
 * objects (the old app stored whole cards).
 */
export interface DeckDraft {
  name: string;
  main: string[];
  egg: string[];
  /** Chosen cover; `null` = the default cover on save. */
  coverCardNumber: string | null;
  mainSleeveId: string;
  eggSleeveId: string;
}

export const EMPTY_DRAFT: DeckDraft = {
  name: NEW_DECK_NAME,
  main: [],
  egg: [],
  coverCardNumber: null,
  mainSleeveId: DEFAULT_SLEEVE_ID,
  eggSleeveId: DEFAULT_EGG_SLEEVE_ID,
};

/** Longest accepted card id or image code. */
export const CARD_ID_MAX = 64;

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= CARD_ID_MAX;

const idList = (value: unknown, max: number): string[] | null =>
  Array.isArray(value) && value.length <= max && value.every(isId) ? [...value] : null;

export const serializeDraft = (draft: DeckDraft): string => JSON.stringify(draft);

/**
 * The stored draft, or `null` when missing, not JSON or malformed. Unknown sleeves fall back to
 * the defaults, an over-long name is cut to 35 characters.
 */
export function parseDraft(raw: string | null): DeckDraft | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const main = idList(record.main, MAX_MAIN);
  const egg = idList(record.egg, MAX_EGG);
  if (typeof record.name !== 'string' || main === null || egg === null) return null;
  const cover = record.coverCardNumber;
  const mainSleeve = record.mainSleeveId;
  const eggSleeve = record.eggSleeveId;
  return {
    name: record.name.slice(0, DECK_NAME_MAX),
    main,
    egg,
    coverCardNumber: isId(cover) ? cover : null,
    mainSleeveId:
      typeof mainSleeve === 'string' && isSleeveId(mainSleeve) ? mainSleeve : DEFAULT_SLEEVE_ID,
    eggSleeveId:
      typeof eggSleeve === 'string' && isEggSleeveId(eggSleeve) ? eggSleeve : DEFAULT_EGG_SLEEVE_ID,
  };
}
