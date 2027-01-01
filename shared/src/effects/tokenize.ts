import { explainKeyword, keywordRulingsUrl } from './keywords';
import { isEffectTiming } from './timing';
import { isTrait } from './traits';

/** Pink chip for hand/breeding/trash and per-turn limits, blue for every other timing. */
export type TimingVariant = 'pink' | 'blue';

/**
 * One rendered piece of an effect text (old `HighlightedKeyWords.tsx`). Plain text keeps the DNA
 * colour emoji the pre-pass put into it; `br` is a line break from "\n".
 */
export type EffectToken =
  | { type: 'text'; text: string }
  | { type: 'br' }
  | { type: 'timing'; label: string; variant: TimingVariant }
  | { type: 'rule'; label: string }
  | { type: 'trait'; label: string }
  | { type: 'special'; label: string }
  | { type: 'evolution'; label: string }
  | { type: 'name'; label: string }
  | { type: 'keyword'; label: string; explanation: string; url: string }
  | { type: 'burst-chip'; label: 'Burst Digivolve' };

const SPECIAL_EFFECTS: ReadonlySet<string> = new Set([
  'DigiXros -1',
  'DigiXros -2',
  'DigiXros -3',
  'DigiXros -4',
  'Burst Digivolve',
  'DNA Digivolve',
  'Link',
]);

const EVOLUTION_EFFECTS: ReadonlySet<string> = new Set([
  'Digivolve',
  'App Fusion',
  'Arts Digivolve',
]);
const ASSEMBLY = /^Assembly\s*[-+]?\d*$/;

/** First-word marker of BT19-100, whose first timing chip the old app forced to the pink variant. */
const BT19_100_MARKER =
  "When an opponent's Digimon attacks, if all of your Digimon and Tamers have the";

const DNA_EMOJI: Readonly<Record<string, string>> = {
  red: '🔴',
  yellow: '🟡',
  green: '🟢',
  blue: '🔵',
  purple: '🟣',
  black: '⚫',
  white: '⚪',
  all: '🌈',
};

const timingVariant = (word: string): TimingVariant =>
  word === 'Hand' || word.includes('Per Turn') || word === 'Breeding' || word === 'Trash'
    ? 'pink'
    : 'blue';

/**
 * Where a card's effect works from, written in curly brackets by today's card data ("{Hand}
 * [Counter] …"; before "[Hand]"): the pink chip, like the bracket form (human 2026-12-29,
 * divergence #157). Any other "{x}" stays plain text.
 */
const LOCATIONS = 'Hand|Breeding|Trash|Security';
/** The per-turn limits, which the same data writes in parentheses ("(Once Per Turn)"): pink too. */
const LIMITS = 'Once Per Turn|Twice Per Turn';

/** Splits plain text on "\n" into text and `br` tokens (empty lines produce no text token). */
function pushText(tokens: EffectToken[], text: string) {
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (line) tokens.push({ type: 'text', text: line });
    if (i !== lines.length - 1) tokens.push({ type: 'br' });
  });
}

function bracketToken(
  word: string,
  variantWord: string,
  traits: ReadonlySet<string> | undefined,
): EffectToken {
  if (isEffectTiming(word))
    return { type: 'timing', label: word, variant: timingVariant(variantWord) };
  if (word === 'Rule') return { type: 'rule', label: word };
  if (isTrait(word) || traits?.has(word)) return { type: 'trait', label: word };
  if (SPECIAL_EFFECTS.has(word)) return { type: 'special', label: word };
  if (EVOLUTION_EFFECTS.has(word) || ASSEMBLY.test(word)) return { type: 'evolution', label: word };
  return { type: 'name', label: word };
}

/**
 * Effect text → tokens, reproducing the old highlighter exactly:
 * - text starting with "[DNA Digivolve]": every space-separated word that is a lowercase colour
 *   (or "all") becomes its emoji;
 * - text starting with "＜Burst Digivolve:": a Burst Digivolve chip, then the tokens of
 *   `text.substring(17, text.length - 1)` (recursively);
 * - otherwise `[x]` and `＜x＞` are matched left to right without nesting; `[x]` classifies as
 *   timing, "Rule", trait, special, evolution, else card name; `＜x＞` is a keyword pill. ASCII
 *   `<x>` and every other character stay plain text.
 * `traits` (human 2026-12-31, #159): further trait words besides the fixed list, the card list's
 * own (`cardTraits`); a word in both the timing list and `traits` stays a timing.
 * Not from the old highlighter (human 2026-12-29, #157): a location in curly brackets (`{Hand}`,
 * `{Breeding}`, `{Trash}`, `{Security}`) and a per-turn limit in parentheses (`(Once Per Turn)`,
 * `(Twice Per Turn)`) are pink timing chips; they do not count as the "first" chip of the
 * BT19-100 workaround.
 */
export function tokenizeEffect(text: string, traits?: ReadonlySet<string>): EffectToken[] {
  let source = text;
  if (text.startsWith('[DNA Digivolve]')) {
    source = text
      .split(' ')
      .map((word) => DNA_EMOJI[word] ?? word)
      .join(' ');
  }

  if (text.startsWith('＜Burst Digivolve:')) {
    return [
      { type: 'burst-chip', label: 'Burst Digivolve' },
      ...tokenizeEffect(text.substring(17, text.length - 1), traits),
    ];
  }

  const isBt19100 = text.includes(BT19_100_MARKER);
  const regex = new RegExp(
    `(\\[([^\\]]+)\\]|＜([^＞]+)＞|\\{(${LOCATIONS})\\}|\\((${LIMITS})\\))`,
    'g',
  );
  const tokens: EffectToken[] = [];
  let lastIndex = 0;
  let first = true;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(source)) !== null) {
    pushText(tokens, source.slice(lastIndex, match.index));
    if (match[0][0] === '{' || match[0][0] === '(') {
      tokens.push({ type: 'timing', label: (match[4] ?? match[5])!, variant: 'pink' });
      lastIndex = regex.lastIndex;
      continue;
    }
    if (match[0][0] === '[') {
      const word = match[2]!;
      tokens.push(bracketToken(word, isBt19100 && first ? 'Per Turn' : word, traits));
    } else {
      // The old tooltip removed the first ＜ and the first ＞ of the full match.
      const keyword = match[1]!.replace('＜', '').replace('＞', '');
      tokens.push({
        type: 'keyword',
        label: match[3]!,
        explanation: explainKeyword(keyword),
        url: keywordRulingsUrl(keyword),
      });
    }
    first = false;
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < source.length) pushText(tokens, source.slice(lastIndex));
  return tokens;
}
