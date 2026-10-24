import type { CardInstance, Modifiers } from '../types/state';

/** Legacy modifier menu: at most 6 keyword tags, at most 3 colours. */
export const MAX_KEYWORDS = 6;
export const MAX_COLORS = 3;

/** Marker keywords with their own toggles in the legacy menu; they do not count towards the 6. */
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
