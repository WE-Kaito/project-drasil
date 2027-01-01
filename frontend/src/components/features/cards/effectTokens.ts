import { tokenizeEffect, type Card, type EffectToken } from '@drasil/shared';

/** Card fields rendered through the effect highlighter. */
export type EffectField =
  | 'mainEffect'
  | 'inheritedEffect'
  | 'securityEffect'
  | 'specialDigivolve'
  | 'burstDigivolve'
  | 'digiXros'
  | 'dnaDigivolve'
  | 'rule'
  | 'linkEffect'
  | 'linkRequirement'
  | 'assembly'
  | 'dualEffect'
  | 'optionCardEffect'
  | 'optionColor';

type CardTokens = Partial<Record<EffectField, EffectToken[]>>;

/**
 * Tokens per card and field, computed on first use and kept for the session (outside React), so
 * hovering back and forth never re-tokenizes. Keyed by unique card number; each entry remembers the
 * card object it was computed for: cards from the card index are stable objects (`staleTime:
 * Infinity`), so the entry is reused, while an edited card (the custom card draft gets a new object
 * per edit, same number) recomputes instead of showing stale text. The same holds for `traits`, the
 * card list's trait words (`useCardTraits`): a new set (cards loaded or refetched) recomputes.
 */
const cache = new Map<
  string,
  { card: Card; traits: ReadonlySet<string> | undefined; tokens: CardTokens }
>();

/** Effect tokens of `card[field]`; `optionColor` is the old "Option Color: <requirement>" line. */
export function effectTokens(
  card: Card,
  field: EffectField,
  traits?: ReadonlySet<string>,
): EffectToken[] {
  let entry = cache.get(card.uniqueCardNumber);
  if (!entry || entry.card !== card || entry.traits !== traits) {
    entry = { card, traits, tokens: {} };
    cache.set(card.uniqueCardNumber, entry);
  }
  let tokens = entry.tokens[field];
  if (!tokens) {
    const text =
      field === 'optionColor'
        ? `Option Color: ${card.optionCardColorRequirement ?? ''}`
        : (card[field] ?? '');
    tokens = tokenizeEffect(text, traits);
    entry.tokens[field] = tokens;
  }
  return tokens;
}
