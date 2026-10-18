/** Cards that may not be played at all (old app's DeckReadyCheck.tsx). */
export const BANNED_CARDS: ReadonlySet<string> = new Set(['BT5-109', 'BT2-090', 'EX5-065']);

/** Cards limited to one copy per deck (old app's DeckReadyCheck.tsx). */
export const LIMITED_TO_ONE: ReadonlySet<string> = new Set([
  'BT16-011',
  'EX3-057',
  'EX4-006',
  'EX1-021',
  'BT19-040',
  'EX2-070',
  'BT4-111',
  'BT17-069',
  'BT4-104',
  'P-029',
  'P-030',
  'BT11-033',
  'ST9-09',
  'EX4-030',
  'P-123',
  'P-130',
  'BT15-057',
  'BT9-098',
  'ST2-13',
  'BT14-084',
  'BT14-002',
  'BT15-102',
  'EX5-015',
  'EX5-018',
  'EX5-062',
  'BT13-012',
  'BT2-069',
  'BT7-069',
  'BT3-054',
  'EX2-039',
  'P-008',
  'P-025',
  'BT11-064',
  'BT7-107',
  'BT10-009',
  'BT7-038',
  'BT7-064',
  'BT2-047',
  'BT3-103',
  'BT6-100',
  'EX1-068',
  'BT7-072',
  'BT3-092',
  'BT23-032',
  'BT10-080',
  'EX5-059',
  'EX5-061',
  'BT1-090',
  'BT6-104',
  'BT13-110',
]);

export type DeckReadiness = 'incomplete' | 'restricted' | 'ready';

/** Copies per base number (the part before `_`), over main and egg deck. */
function countBase(ids: readonly string[]) {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const base = id.split('_')[0]!;
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  return counts;
}

/** True when the deck breaks a ban, a one-copy limit or a choice restriction. */
export function violatesRestrictions(main: readonly string[], egg: readonly string[]): boolean {
  const count = countBase([...main, ...egg]);
  const has = (card: string) => (count.get(card) ?? 0) > 0;
  for (const card of BANNED_CARDS) if (has(card)) return true;
  for (const card of LIMITED_TO_ONE) if ((count.get(card) ?? 0) > 1) return true;
  if (has('EX2-007') && has('EX7-064')) return true; // choice restriction
  return has('BT20-037') && (has('BT17-035') || has('EX8-037')); // choice restriction
}

/**
 * Ready chip state: `incomplete` when the main deck is not exactly 50 cards, else `restricted`
 * when it violates bans/restrictions, else `ready`. The egg deck size is not checked.
 */
export function deckReadiness(main: readonly string[], egg: readonly string[]): DeckReadiness {
  if (main.length !== 50) return 'incomplete';
  if (violatesRestrictions(main, egg)) return 'restricted';
  return 'ready';
}
