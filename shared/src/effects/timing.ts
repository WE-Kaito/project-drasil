/**
 * Effect timing labels (old `utils/effectTiming.ts`), verbatim and in the old order. The typo
 * "Enf of Opponent's Turn" is old data and stays.
 */
export const EFFECT_TIMINGS = [
  'On Play',
  'When Digivolving',
  'When Attacking',
  'When Linking',
  'End of Attack',
  'On Deletion',
  'Your Turn',
  'All Turns',
  "Opponent's Turn",
  "End of Opponent's Turn",
  'Start of Your Turn',
  'End of Your Turn',
  "Enf of Opponent's Turn",
  'Security',
  'Main',
  'Start of Your Main Phase',
  "Start of Opponent's Main Phase",
  'Once Per Turn',
  'Twice Per Turn',
  'Trash',
  'Hand',
  'Breeding',
  'Counter',
  'End of All Turns',
] as const;

export type EffectTiming = (typeof EFFECT_TIMINGS)[number];

const TIMING_SET: ReadonlySet<string> = new Set(EFFECT_TIMINGS);

export const isEffectTiming = (word: string): word is EffectTiming => TIMING_SET.has(word);
