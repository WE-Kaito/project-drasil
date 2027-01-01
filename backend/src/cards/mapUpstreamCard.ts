import {
  cardImageUrl,
  isCardRarity,
  type Card,
  type CardRarity,
  type CardRestrictions,
} from '@drasil/shared';

/** Upstream card list (TakaOtaku/Digimon-Card-App, English). */
export const UPSTREAM_CARDS_URL =
  'https://raw.githubusercontent.com/TakaOtaku/Digimon-Card-App/main/src/assets/cardlists/PreparedDigimonCardsENG.json';

/**
 * Further upstream lists of the same shape, merged after the main list (human 2026-12-24, ADR-093):
 * the Digimon Alysion cards (BD / SD / ED numbers) the ST-25 / ST-26 starter decks hold. Of this
 * list only the cards a starter deck holds are kept (`isOfferedCard`, human 2026-12-31).
 */
export const UPSTREAM_EXTRA_CARDS_URLS: readonly string[] = [
  'https://raw.githubusercontent.com/TakaOtaku/Digimon-Card-App/main/src/assets/cardlists/PreparedAlysionCardsENG.json',
];

/**
 * Version of the mapping below. It is part of the stored source hash (`cardSync`), so a new version
 * re-maps and re-stores an unchanged upstream body. 2: `rarity` (2026-11-09). 3: the extra lists
 * (2026-12-24, ADR-093; same field rules, bumped so the first boot after the deploy syncs at once).
 * 4: a digivolve condition's level as text (2027-01-01).
 */
export const CARD_MAPPING_VERSION = 4;

/** Placeholder entries upstream; never cards. */
const CATEGORY_PLACEHOLDER = '[[:Category:|]]';

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** Upstream "-" (and a missing value) → null. */
const dash = (value: unknown): string | null => {
  const s = str(value);
  return s === null || s === '-' ? null : s;
};

/** Java `Integer.parseInt(value.trim())`, 0 when it is not an integer. */
const safeParseInt = (value: string): number => {
  const trimmed = value.trim();
  return /^[+-]?\d+$/.test(trimmed) ? Number.parseInt(trimmed, 10) : 0;
};

const dashInt = (value: unknown): number | null => {
  const s = dash(value);
  return s === null ? null : safeParseInt(s);
};

const split = (value: unknown): string[] => (str(value) ?? '').split('/');

/**
 * `https://web-garage.takaotaku.de/<file name of cardImage without extension>.webp`; the card id
 * when cardImage is empty.
 */
export function buildImageUrl(cardImage: unknown, cardId: string): string {
  let fileName = (str(cardImage) ?? '').trim();
  fileName = fileName.slice(fileName.lastIndexOf('/') + 1);
  if (fileName === '') fileName = cardId;
  const dot = fileName.lastIndexOf('.');
  if (dot > 0) fileName = fileName.slice(0, dot);
  return cardImageUrl(fileName);
}

/** "Lv.3" → 3. A value without "." is malformed and throws (the card is skipped). */
function parseLevel(value: unknown): number | null {
  const s = dash(value);
  if (s === null) return null;
  const part = s.split('.')[1];
  if (part === undefined) throw new Error(`malformed cardLv "${s}"`);
  return safeParseInt(part);
}

/** Upstream `rarity` ("C" … "P"), trimmed and upper-cased; "-", missing and unknown → null. */
export function parseRarity(value: unknown): CardRarity | null {
  const s = str(value)?.trim().toUpperCase();
  return isCardRarity(s) ? s : null;
}

function parseRestrictions(value: unknown): CardRestrictions | null {
  if (!isRecord(value)) return null;
  return {
    chinese: str(value.chinese) ?? '',
    english: str(value.english) ?? '',
    japanese: str(value.japanese) ?? '',
    korean: str(value.korean) ?? '',
  };
}

/**
 * Maps one upstream entry to a `Card` with the old backend's field rules. Returns null for entries
 * that are not cards (no id or English name, category placeholders). Throws on malformed values;
 * the caller skips that card.
 */
export function mapUpstreamCard(raw: unknown): Card | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id)?.trim();
  const name = isRecord(raw.name) ? str(raw.name.english) : null;
  if (!id || !name || name === CATEGORY_PLACEHOLDER) return null;

  const conditions = Array.isArray(raw.digivolveCondition) ? raw.digivolveCondition : [];
  return {
    uniqueCardNumber: id,
    name,
    imgUrl: buildImageUrl(raw.cardImage, id),
    cardType: str(raw.cardType) ?? '',
    color: split(raw.color),
    attribute: dash(raw.attribute),
    cardNumber: dash(raw.cardNumber),
    // The level as upstream writes it: "5", or a stage's short form such as "Ult." (human
    // 2027-01-01; until then only a plain number was kept).
    digivolveConditions: conditions.filter(isRecord).map((condition) => ({
      color: str(condition.color) ?? '',
      cost: safeParseInt(str(condition.cost) ?? ''),
      level: dash(condition.level)?.trim() || null,
    })),
    specialDigivolve: dash(raw.specialDigivolve),
    stage: dash(raw.form),
    digiType: split(raw.type),
    dp: dashInt(raw.dp),
    playCost: dashInt(raw.playCost),
    level: parseLevel(raw.cardLv),
    mainEffect: dash(raw.effect),
    inheritedEffect: dash(raw.digivolveEffect),
    aceEffect: dash(raw.aceEffect),
    burstDigivolve: dash(raw.burstDigivolve),
    digiXros: dash(raw.digiXros),
    dnaDigivolve: dash(raw.dnaDigivolve),
    securityEffect: dash(raw.securityEffect),
    rule: dash(raw.rule),
    linkDP: (() => {
      const s = dash(raw.linkDP);
      return s === null ? null : safeParseInt(s.replace(/[^\d-]/g, ''));
    })(),
    linkEffect: dash(raw.linkEffect),
    linkRequirement: dash(raw.linkRequirement),
    assembly: dash(raw.assembly),
    dualEffect: dash(raw.dualEffect),
    optionCardColorRequirement: dash(raw.optionCardColourRequirement),
    optionCardEffect: dash(raw.optionCardEffect),
    restrictions: parseRestrictions(raw.restrictions),
    illustrator: str(raw.illustrator),
    rarity: parseRarity(raw.rarity),
  };
}
