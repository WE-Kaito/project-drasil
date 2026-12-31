import {
  MARKER_KEYWORDS,
  detectSecurityAttacks,
  detectStackKeywords,
  faceUpSourceCards,
  isTamerWithDp,
  type BoardStack,
  type Card,
} from '@drasil/shared';

/**
 * Badges of a stack's top card (legacy `Card.tsx`, battle-area / breeding locations): final DP incl.
 * the linked cards' linkDP and `plusDp`, the security-attack modifier, level, ACE overflow, keyword
 * tags, the "treated as" colours when they differ from the printed ones, and the marker overlays.
 * Computed once per stack content in the game store's write path, never on hover or render.
 */
export interface TopCardInfo {
  /** `null` when the card shows no DP badge (no printed DP: tamers, options, eggs without DP). */
  dp: number | null;
  /** -1 below the printed DP, 1 above, 0 equal (legacy colours: pink / green / ghostwhite). */
  dpTrend: -1 | 0 | 1;
  /** Legacy `getNumericModifier`: "+1", "-1", or "" for 0. */
  secAtk: string;
  level: number | null;
  /** Legacy `ACE-<digit after the first "-">`, or null. */
  ace: string | null;
  /** Keyword tags without the markers SICK / TAUNT / IMMUNE, in modifier order. */
  keywords: string[];
  /** Effective colours when they differ from the printed ones (legacy `showColors`), else empty. */
  colors: string[];
  sick: boolean;
  taunt: boolean;
  immune: boolean;
}

const sameColors = (a: readonly string[], b: readonly string[]) => {
  if (a.length !== b.length) return false;
  const x = [...a].sort();
  const y = [...b].sort();
  return x.every((v, i) => v === y[i]);
};

/** Legacy `getNumericModifier`: sign-prefixed number, empty for zero. */
export const numericModifier = (n: number): string => (n === 0 ? '' : n > 0 ? `+${n}` : `${n}`);

/** Legacy `ACE-<digit after the first "-">` of the card's ACE (Overflow) effect, or null. */
export function aceLabel(card: Pick<Card, 'aceEffect'> | undefined): string | null {
  const aceEffect = card?.aceEffect ?? null;
  if (!aceEffect) return null;
  return `ACE-${aceEffect[aceEffect.indexOf('-') + 1] ?? ''}`;
}

/**
 * A stack whose face-up top card is a Tamer: the battle rows stand these at their right end
 * (experimental, human 2026-12-25, divergence #156).
 */
export function isTamerStack(
  stack: Pick<BoardStack, 'cards'> | null | undefined,
  catalog: (cardId: string) => Pick<Card, 'cardType'> | undefined,
): boolean {
  const top = stack?.cards.at(-1);
  return !!top?.faceUp && catalog(top.cardId)?.cardType === 'Tamer';
}

/** Only the overflow of that label ("-4"), as the field cards' ACE chip shows it; or null. */
export const aceOverflow = (card: Pick<Card, 'aceEffect'> | undefined): string | null =>
  aceLabel(card)?.slice(3) ?? null;

const caches = {
  battleArea: new WeakMap<BoardStack, TopCardInfo | null>(),
  breedingArea: new WeakMap<BoardStack, TopCardInfo | null>(),
};

/**
 * Info for the stack's top card, or null for a stack without cards (linked only) or a face-down top.
 * Cached per stack object: the reducer's structural sharing keeps unchanged stacks identical, so
 * unchanged stacks keep their info object (and their subscribers stay quiet).
 */
export function topCardInfo(
  stack: BoardStack,
  zone: 'battleArea' | 'breedingArea',
  catalog: (cardId: string) => Card | undefined,
): TopCardInfo | null {
  const cache = caches[zone];
  if (cache.has(stack)) return cache.get(stack)!;
  const info = compute(stack, zone, catalog);
  cache.set(stack, info);
  return info;
}

function compute(
  stack: BoardStack,
  zone: 'battleArea' | 'breedingArea',
  catalog: (cardId: string) => Card | undefined,
): TopCardInfo | null {
  const top = stack.cards.at(-1);
  if (!top || !top.faceUp) return null;
  const card = catalog(top.cardId);
  const m = top.modifiers;
  const markers = new Set(m.keywords.filter((k) => MARKER_KEYWORDS.includes(k)));
  // Legacy `isModifiersAllowed`: battle area, and a Digimon type or a tamer with DP. The breeding
  // area shows level / ACE / detected keywords only.
  const tamerDp = card ? isTamerWithDp(card) : false;
  const modifiable =
    zone === 'battleArea' && card !== undefined && (card.cardType.includes('Digimon') || tamerDp);
  // Detected from the main effect + the face-up sources' inherited effects (#41, legacy utils).
  const sources = faceUpSourceCards(stack.cards, catalog);
  const detected = detectStackKeywords(stack.cards, catalog);
  const detectedSecAtk = card ? detectSecurityAttacks(card, sources) : 0;
  const linkDp = stack.linked.reduce((sum, c) => sum + (catalog(c.cardId)?.linkDP ?? 0), 0);
  const printed = card?.dp ?? null;
  const dp =
    modifiable && (printed !== null || tamerDp)
      ? Math.max(0, (printed ?? 0) + linkDp + m.plusDp)
      : null;
  const keywords = [...new Set([...detected, ...(modifiable ? m.keywords : [])])].filter(
    (k) => !MARKER_KEYWORDS.includes(k),
  );
  return {
    dp,
    // Legacy colours: pink below the printed DP, ghostwhite equal, green otherwise.
    dpTrend: dp === null ? 0 : printed !== null && dp < printed ? -1 : dp === printed ? 0 : 1,
    secAtk: modifiable ? numericModifier(m.plusSecurityAttacks + detectedSecAtk) : '',
    level: card?.level ?? null,
    ace: aceLabel(card),
    keywords,
    colors: modifiable && card && !sameColors(m.colors, card.color) ? [...m.colors] : [],
    sick: markers.has('SICK'),
    taunt: markers.has('TAUNT'),
    immune: markers.has('IMMUNE'),
  };
}
