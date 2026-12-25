import type { Card } from '../types/card';
import type { CardInstance, Modifiers, PlayerState } from '../types/state';
import {
  extractStandaloneEffectKeywords,
  hasModifierMenu,
  isTamerWithDp,
} from '../effects/fieldKeywords';

/**
 * Modifier menu: at most 10 keyword tags (legacy 6, raised by the human 2026-11-15, divergence
 * #134), at most 3 colours.
 */
export const MAX_KEYWORDS = 10;
export const MAX_COLORS = 3;

/** Marker keywords with their own toggles in the legacy menu; they do not count towards the limit. */
export const MARKER_KEYWORDS: readonly string[] = ['SICK', 'TAUNT', 'IMMUNE'];

export const defaultModifiers = (printedColors: string[]): Modifiers => ({
  plusDp: 0,
  plusSecurityAttacks: 0,
  keywords: [],
  colors: [...printedColors],
});

/** Rejection reason, or null when the modifiers are within the legacy menu's limits. */
export function validateModifiers(m: Modifiers): string | null {
  if (!Number.isFinite(m.plusDp) || !Number.isFinite(m.plusSecurityAttacks))
    return 'bad-modifier-value';
  const tags = m.keywords.filter((k) => !MARKER_KEYWORDS.includes(k));
  if (tags.length > MAX_KEYWORDS) return 'too-many-keywords';
  if (m.colors.length > MAX_COLORS) return 'too-many-colors';
  // Legacy submit was disabled while no colour was selected.
  if (m.colors.length === 0) return 'no-colors';
  return null;
}

/**
 * Legacy server stacking rule (`updateBoardStateForCardMove`): the new top takes the old top's
 * plusDp / plusSecurityAttacks / keywords where its own are 0 / empty, keeps its own colours; the old
 * top is reset completely, colours back to its printed colours.
 */
export function inheritModifiers(
  incoming: CardInstance,
  prevTop: CardInstance,
  prevTopPrinted: string[],
): { incoming: CardInstance; prevTop: CardInstance } {
  const a = incoming.modifiers;
  const b = prevTop.modifiers;
  return {
    incoming: {
      ...incoming,
      modifiers: {
        plusDp: a.plusDp === 0 ? b.plusDp : a.plusDp,
        plusSecurityAttacks:
          a.plusSecurityAttacks === 0 ? b.plusSecurityAttacks : a.plusSecurityAttacks,
        keywords: a.keywords.length === 0 ? [...b.keywords] : a.keywords,
        colors: a.colors,
      },
    },
    prevTop: { ...prevTop, modifiers: defaultModifiers(prevTopPrinted) },
  };
}

/** A marker of the SICK / TAUNT / IMMUNE toggles. */
export type MarkerKeyword = 'SICK' | 'TAUNT' | 'IMMUNE';

/**
 * Marker changes of the battle-area "Set Modifiers" (human 2026-10-30, divergence #78):
 * `true` = mark, `false` = unmark, absent = leave as it is.
 */
export type MarkerChanges = Partial<Record<MarkerKeyword, boolean>>;

/**
 * Cards the battle-area "Set Modifiers" applies to (human 2026-10-30, divergence #78): the face-up
 * top card of every own battle-area stack whose card has the single-card "Set Modifiers…" menu
 * (`hasModifierMenu`: Digimon / Digimon-Option types and the tamers with DP). Sources, linked
 * cards, face-down tops and the breeding area are left out. Battle-area order.
 */
export function battleAreaModifierTargets(
  player: Pick<PlayerState, 'battleArea'>,
  catalog: (cardId: string) => Pick<Card, 'cardType' | 'cardNumber'> | undefined,
): CardInstance[] {
  return player.battleArea.flatMap((stack) => {
    const top = stack.cards.at(-1);
    if (!top || !top.faceUp) return [];
    const card = catalog(top.cardId);
    return card && hasModifierMenu(card) ? [top] : [];
  });
}

/**
 * One card's modifiers after the battle-area "Set Modifiers": DP and security-attack values are
 * added to the card's own, markers set / removed / left; keyword tags and colours stay.
 */
export function addModifiers(
  m: Modifiers,
  change: { plusDp: number; plusSecurityAttacks: number; markers: MarkerChanges },
): Modifiers {
  let keywords = m.keywords;
  for (const k of MARKER_KEYWORDS as readonly MarkerKeyword[]) {
    const set = change.markers[k];
    if (set === true && !keywords.includes(k)) keywords = [...keywords, k];
    if (set === false && keywords.includes(k)) keywords = keywords.filter((x) => x !== k);
  }
  return {
    plusDp: m.plusDp + change.plusDp,
    plusSecurityAttacks: m.plusSecurityAttacks + change.plusSecurityAttacks,
    keywords: keywords === m.keywords ? [...m.keywords] : keywords,
    colors: [...m.colors],
  };
}

/**
 * Auto-SICK on play (human 2026-11-11, divergence #119): a Digimon or a tamer (`cardType` exactly
 * "Digimon" / "Tamer"; every tamer since human 2026-12-25, before only the tamers with DP) played
 * from the hand as a new battle-area stack enters sick unless its main effect has ＜Rush＞
 * as a standalone keyword (the same detection as the field keyword badges, so "gains ＜Rush＞"
 * prose does not count; inherited / link effects are not looked at).
 */
export function entersSick(
  card: Pick<Card, 'cardType' | 'cardNumber' | 'mainEffect'> | undefined,
): boolean {
  if (!card) return false;
  if (card.cardType !== 'Digimon' && card.cardType !== 'Tamer' && !isTamerWithDp(card))
    return false;
  return !extractStandaloneEffectKeywords(card.mainEffect).includes('Rush');
}

/** The SICK marker added the way the "Set Modifiers" marker toggle adds it (outside the 6 tags). */
export const withSickMarker = (m: Modifiers): Modifiers =>
  addModifiers(m, { plusDp: 0, plusSecurityAttacks: 0, markers: { SICK: true } });

/** The SICK marker removed the way the "Set Modifiers" marker toggle removes it (other keywords stay). */
export const withoutSickMarker = (m: Modifiers): Modifiers =>
  addModifiers(m, { plusDp: 0, plusSecurityAttacks: 0, markers: { SICK: false } });

/**
 * A "Set Modifiers" that adds the Rush tag (human 2026-11-11, divergence #121): the card may attack
 * this turn, so the reducer drops its SICK marker with it.
 */
export const gainsRush = (before: Modifiers, after: Modifiers): boolean =>
  after.keywords.includes('Rush') && !before.keywords.includes('Rush');

/** True when `m` equals the defaults for these printed colours (nothing for a clear to reset). */
export function isDefaultModifiers(m: Modifiers, printedColors: readonly string[]): boolean {
  return (
    m.plusDp === 0 &&
    m.plusSecurityAttacks === 0 &&
    m.keywords.length === 0 &&
    m.colors.length === printedColors.length &&
    m.colors.every((c, i) => c === printedColors[i])
  );
}

/**
 * Cards the battle-area "Clear Modifiers" resets (human 2026-10-30, divergence #78): the
 * `battleAreaModifierTargets` whose modifiers differ from the defaults (printed colours).
 */
export function battleAreaClearTargets(
  player: Pick<PlayerState, 'battleArea'>,
  catalog: (cardId: string) => Pick<Card, 'cardType' | 'cardNumber' | 'color'> | undefined,
): CardInstance[] {
  return battleAreaModifierTargets(player, catalog).filter(
    (c) => !isDefaultModifiers(c.modifiers, catalog(c.cardId)?.color ?? []),
  );
}
