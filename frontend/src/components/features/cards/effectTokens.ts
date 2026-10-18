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
 * hovering back and forth never re-tokenizes. Keyed by unique card number; card data is immutable
 * per session (`staleTime: Infinity`).
 */
const cache = new Map<string, CardTokens>();

/** Effect tokens of `card[field]`; `optionColor` is the old "Option Color: <requirement>" line. */
export function effectTokens(card: Card, field: EffectField): EffectToken[] {
  let entry = cache.get(card.uniqueCardNumber);
  if (!entry) {
    entry = {};
    cache.set(card.uniqueCardNumber, entry);
  }
  let tokens = entry[field];
  if (!tokens) {
    const text =
      field === 'optionColor'
        ? `Option Color: ${card.optionCardColorRequirement ?? ''}`
        : (card[field] ?? '');
    tokens = tokenizeEffect(text);
    entry[field] = tokens;
  }
  return tokens;
}
