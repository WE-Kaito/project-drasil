import {
  DEFAULT_EGG_SLEEVE_ID,
  DEFAULT_SLEEVE_ID,
  EGG_SLEEVES,
  SLEEVES,
  type SleeveMeta,
} from '@drasil/shared';

const byId = (list: readonly SleeveMeta[]) => new Map(list.map((s) => [s.id, s]));
const mainSleeves = byId(SLEEVES);
const eggSleeves = byId(EGG_SLEEVES);

/** Shown when an image fails to load (old `handleImageError`), for sleeves and covers alike. */
export const CARD_BACK_URL = '/cards/card-back.jpg';
export const HACKMON_URL = '/cards/hackmon.webp';

/** Main deck sleeve image; an unknown id shows the default sleeve. */
export function sleeveUrl(id: string): string {
  const sleeve = mainSleeves.get(id) ?? mainSleeves.get(DEFAULT_SLEEVE_ID)!;
  return `/sleeves/main/${sleeve.id}.${sleeve.ext}`;
}

/** Egg deck sleeve image; an unknown id shows the default egg sleeve. */
export function eggSleeveUrl(id: string): string {
  const sleeve = eggSleeves.get(id) ?? eggSleeves.get(DEFAULT_EGG_SLEEVE_ID)!;
  return `/sleeves/egg/${sleeve.id}.${sleeve.ext}`;
}

/** `onError` handler: swap a broken image for the card back once. */
export function showCardBackOnError(event: { currentTarget: HTMLImageElement }) {
  const img = event.currentTarget;
  if (!img.src.endsWith(CARD_BACK_URL)) img.src = CARD_BACK_URL;
}
