/** One digivolve requirement. `level` is null when the upstream value is not a plain number. */
export interface DigivolveCondition {
  color: string;
  cost: number;
  level: number | null;
}

/** Card rarities the app knows (upstream `rarity`, human 2026-11-09). */
export const CARD_RARITIES = ['C', 'U', 'R', 'SR', 'SEC', 'P'] as const;

export type CardRarity = (typeof CARD_RARITIES)[number];

export const isCardRarity = (value: unknown): value is CardRarity =>
  typeof value === 'string' && (CARD_RARITIES as readonly string[]).includes(value);

/** Ban/restriction text per region, passed through from upstream unchanged. */
export interface CardRestrictions {
  chinese: string;
  english: string;
  japanese: string;
  korean: string;
}

/**
 * A card as served by `GET /api/cards`. Field set and semantics match the old backend's mapping of
 * the upstream card list; every upstream "-" becomes `null`.
 */
export interface Card {
  /** Upstream `id`, e.g. "BT1-009" or an alt art "ST15-02_P1". Unique. */
  uniqueCardNumber: string;
  name: string;
  imgUrl: string;
  cardType: string;
  color: string[];
  attribute: string | null;
  /** Base number shared by all arts of a card, e.g. "ST15-02". */
  cardNumber: string | null;
  digivolveConditions: DigivolveCondition[];
  specialDigivolve: string | null;
  stage: string | null;
  digiType: string[];
  dp: number | null;
  playCost: number | null;
  level: number | null;
  mainEffect: string | null;
  inheritedEffect: string | null;
  aceEffect: string | null;
  burstDigivolve: string | null;
  digiXros: string | null;
  dnaDigivolve: string | null;
  securityEffect: string | null;
  rule: string | null;
  linkDP: number | null;
  linkEffect: string | null;
  linkRequirement: string | null;
  assembly: string | null;
  dualEffect: string | null;
  optionCardColorRequirement: string | null;
  optionCardEffect: string | null;
  restrictions: CardRestrictions | null;
  illustrator: string | null;
  /**
   * Upstream `rarity` when it is one of `CARD_RARITIES` (trimmed, case-insensitive); `null` for
   * "-", a missing value and anything else (2026-11-09: "UR", 43 printings).
   */
  rarity: CardRarity | null;
}

/** Card images are hosted as `<CARD_IMAGE_BASE_URL><code>.webp`. */
export const CARD_IMAGE_BASE_URL = 'https://web-garage.takaotaku.de/';

/** Image URL for an image code such as "ST7-09" or "P-038_P4-J". */
export const cardImageUrl = (code: string) => `${CARD_IMAGE_BASE_URL}${code}.webp`;

/** Number of the stand-in card for ids that are not in the card list. */
export const FALLBACK_CARD_NUMBER = '1110101';

/** Frontend path of the token image the fallback card shows. */
export const TOKEN_IMAGE_PATH = '/cards/token.jpg';

/** Stand-in for a deck entry whose id is not in the card list (old backend's `fallbackCard`). */
export const FALLBACK_CARD: Card = {
  uniqueCardNumber: FALLBACK_CARD_NUMBER,
  name: 'Fallback Card',
  imgUrl: TOKEN_IMAGE_PATH,
  cardType: 'Digimon',
  color: ['Unknown'],
  attribute: 'Fallback',
  cardNumber: FALLBACK_CARD_NUMBER,
  digivolveConditions: [{ color: 'Unknown', cost: 0, level: 0 }],
  specialDigivolve: null,
  stage: 'Rookie',
  digiType: ['Unknown'],
  dp: 0,
  playCost: 0,
  level: 1,
  mainEffect: 'If you see this card, the actual card was not found.',
  inheritedEffect: null,
  aceEffect: null,
  burstDigivolve: null,
  digiXros: null,
  dnaDigivolve: null,
  securityEffect: null,
  rule: null,
  linkDP: null,
  linkEffect: null,
  linkRequirement: null,
  assembly: null,
  dualEffect: null,
  optionCardColorRequirement: null,
  optionCardEffect: null,
  restrictions: { chinese: '', english: '', japanese: '', korean: '' },
  illustrator: null,
  rarity: null,
};
