import { isCustomCardId } from '../customCards/ids';
import type { Card } from '../types/card';
import type { CardIndex } from './resolveCard';
import {
  CARDS_WITHOUT_LIMIT,
  MAX_COPIES,
  MAX_EGG,
  MAX_MAIN,
  deckCard,
  type DeckLists,
} from './rules';

/**
 * Deck import / export formats of the old DeckImport panel:
 * - `pd`: JSON array of unique card numbers (alt arts kept), main deck first, then eggs.
 * - `tts`: JSON array of base card numbers (Tabletop Simulator, no alt arts), same order.
 * - `text`: "// name", blank line, then "count name number" per base number (digimoncard.dev).
 */
export type DeckFileFormat = 'pd' | 'tts' | 'text';

export const DECK_FILE_FORMATS: readonly DeckFileFormat[] = ['pd', 'tts', 'text'];

/** Placeholder of the textarea per format (old `placeholderMap`). */
export const DECK_FORMAT_PLACEHOLDER: Record<DeckFileFormat, string> = {
  pd: '["BT1-001_P1", ...]',
  tts: '["BT1-001", "BT1-001", "EX5-023", ...]',
  text: '// deck name\n\n3 Agumon BT1-010\n2 Greymon BT1-015\n...',
};

/**
 * Whether `format` leaves custom cards out (ADR-091): Tabletop Simulator and digimoncard.dev know
 * no `CUSTOM-…` numbers; the own `pd` format keeps them (re-importable here while approved).
 */
export const exportOmitsCustomCards = (format: DeckFileFormat) => format !== 'pd';

/**
 * Old `exportDeck`: every entry resolved like the deckbuilder (exact id, else the fallback card,
 * whose number "1110101" is exported as is), main deck first. Custom cards are left out of the
 * `tts` and `text` formats (`exportOmitsCustomCards`, ADR-091).
 */
export function exportDeck(
  deck: DeckLists & { name: string },
  index: CardIndex,
  format: DeckFileFormat,
): string {
  const ids = [...deck.main, ...deck.egg];
  const kept = exportOmitsCustomCards(format) ? ids.filter((id) => !isCustomCardId(id)) : ids;
  const cards = kept.map((id) => deckCard(index, id));
  if (format !== 'text') {
    return JSON.stringify(
      cards.map((card) => (format === 'tts' ? card.cardNumber : card.uniqueCardNumber)),
    );
  }
  // One line per base number, in order of first appearance; the last card of a number names it.
  const byNumber = new Map<string | null, Card>();
  for (const card of cards) byNumber.set(card.cardNumber, card);
  const lines = [...byNumber.values()].map((card) => {
    const count = cards.filter((c) => c.cardNumber === card.cardNumber).length;
    return `${count} ${card.name} ${card.cardNumber}`;
  });
  return `// ${deck.name}\n\n${lines.join('\n')}`;
}

export type ImportError =
  /** Not JSON, not an array of strings, or empty. */
  | 'malformed'
  /** pd/tts: an id that is not in the card list. */
  | 'unknown_card'
  /** Nothing importable left (text: no line matched a card). */
  | 'empty'
  /** More than 50 main or 5 egg cards. */
  | 'deck_limits'
  /** More than 4 copies of a base number (rule cards exempt). */
  | 'copy_limit';

export interface ParsedDeck {
  ok: boolean;
  main: string[];
  egg: string[];
  /** Text format only: the name from a "//" line (set even when the import fails, as before). */
  name?: string;
  errors: ImportError[];
}

const fail = (errors: ImportError[], name?: string): ParsedDeck => ({
  ok: false,
  main: [],
  egg: [],
  errors,
  ...(name !== undefined && { name }),
});

/** Old text parsing: "//" sets the name, "count … number" adds `count` copies of the last word. */
function parseText(text: string): { ids: string[]; name?: string } {
  const ids: string[] = [];
  let name: string | undefined;
  for (const line of text.split('\n')) {
    if (line.startsWith('//')) {
      name = line.replace('//', '').trim();
      continue;
    }
    const parts = line.split(' ');
    if (parts.length < 2 || !Number(parts[0])) continue;
    const amount = Number(parts[0]);
    const id = parts[parts.length - 1]!;
    for (let i = 0; i < amount; i++) ids.push(id);
  }
  return name === undefined ? { ids } : { ids, name };
}

/** pd/tts: a JSON string array, an "Exported from …" first entry dropped. */
function parseJson(text: string): string[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) return null;
  const list = value as string[];
  const normalized = list[0]?.startsWith('Exported from ') ? list.slice(1) : list;
  return normalized.length > 0 ? normalized : null;
}

/**
 * Old `handleImport` + `importDeck`. pd/tts: every entry must exist (pd by unique number, tts by
 * base number), else `unknown_card`. Entries are then looked up by unique number; ones without a
 * card are dropped silently (text format: unknown lines just vanish). Checks: at most 5 Digi-Eggs
 * and 50 others; at most 4 per base number counted over the whole deck, rule cards exempt.
 * Digi-Eggs form the egg deck, everything else the main deck, in input order.
 */
export function parseDeck(text: string, format: DeckFileFormat, index: CardIndex): ParsedDeck {
  let ids: string[];
  let name: string | undefined;
  if (format === 'text') {
    ({ ids, name } = parseText(text));
  } else {
    const list = parseJson(text);
    if (!list) return fail(['malformed']);
    const exists = (id: string) => (format === 'pd' ? index.byId.has(id) : index.byNumber.has(id));
    if (!list.every(exists)) return fail(['unknown_card']);
    ids = list;
  }

  const cards = ids.flatMap((id) => {
    const card = index.byId.get(id);
    return card ? [card] : [];
  });
  if (cards.length === 0) return fail(['empty'], name);

  const eggs = cards.filter((card) => card.cardType === 'Digi-Egg');
  if (eggs.length > MAX_EGG || cards.length - eggs.length > MAX_MAIN) {
    return fail(['deck_limits'], name);
  }
  for (const card of cards) {
    const copies = cards.filter((c) => c.cardNumber === card.cardNumber).length;
    const exempt = card.cardNumber !== null && CARDS_WITHOUT_LIMIT.has(card.cardNumber);
    if (copies > MAX_COPIES && !exempt) return fail(['copy_limit'], name);
  }

  return {
    ok: true,
    main: cards.filter((card) => card.cardType !== 'Digi-Egg').map((c) => c.uniqueCardNumber),
    egg: eggs.map((c) => c.uniqueCardNumber),
    errors: [],
    ...(name !== undefined && { name }),
  };
}
