/**
 * Own-deck order (ADR-074): `PUT /api/decks/order` sends the full ordered id list. It is valid
 * only when it holds every owned id exactly once and nothing else.
 */
export function isDeckOrderOf(ids: unknown, owned: readonly string[]): ids is string[] {
  if (!Array.isArray(ids) || ids.length !== owned.length) return false;
  const left = new Set(owned);
  for (const id of ids) {
    if (typeof id !== 'string' || !left.delete(id)) return false;
  }
  return left.size === 0;
}

/**
 * `items` rearranged to `ids` (an `isDeckOrderOf` list); items whose id is missing from `ids` keep
 * their relative order after the listed ones, unknown ids are skipped.
 */
export function applyDeckOrder<T extends { id: string }>(
  items: readonly T[],
  ids: readonly string[],
): T[] {
  const rank = new Map(ids.map((id, i) => [id, i]));
  return items
    .map((item, i) => ({ item, key: rank.get(item.id) ?? ids.length + i }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item);
}

/** `ids` with the entry at `from` moved to `to` (both clamped indices; same list when equal). */
export function moveDeckId(ids: readonly string[], from: number, to: number): string[] {
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}
