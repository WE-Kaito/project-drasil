import {
  CARD_TYPES,
  digivolveGroups,
  type Card,
  type DigivolveGroup,
  type EffectToken,
} from '@drasil/shared';

/**
 * Pure helpers of the custom card creator (/custom-card): the editor state *is* a `Card`; these
 * build defaults per card type, normalise effect markup and derive what the
 * renderer needs. No React, no DOM.
 */

export type CreatorCardType = (typeof CARD_TYPES)[number];

/** Card colours the frame can paint, in the deckbuilder's order. */
export const FRAME_COLORS = ['Red', 'Yellow', 'Green', 'Blue', 'Purple', 'Black', 'White'] as const;
export type FrameColor = (typeof FRAME_COLORS)[number];

/**
 * Most colours the renderer paints. More than a card may have (`CUSTOM_CARD_COLORS_MAX`): four
 * digivolve conditions can share one circle, and cards saved while four colours were allowed
 * (before 2026-12-31) still render as they were.
 */
export const MAX_PAINTED_COLORS = 4;

/** Digivolve condition colours: the card colours plus "All" (any colour). */
export const CONDITION_COLORS = [...FRAME_COLORS, 'All'] as const;

/** ACE overflow values offered by the editor (real cards: -2 … -6). */
export const OVERFLOW_VALUES = [1, 2, 3, 4, 5, 6, 7] as const;

/** Every text field the creator edits as effect text (rendered with the app's effect markup). */
export type TextField =
  | 'mainEffect'
  | 'inheritedEffect'
  | 'securityEffect'
  | 'specialDigivolve'
  | 'dnaDigivolve'
  | 'digiXros'
  | 'burstDigivolve'
  | 'assembly'
  | 'rule'
  | 'linkRequirement'
  | 'linkEffect'
  | 'dualEffect'
  | 'optionCardEffect'
  | 'optionCardColorRequirement';

/** Optional card sections the editor toggles on and off. */
export type SectionId =
  | 'inherited'
  | 'security'
  | 'rule'
  | 'ace'
  | 'link'
  | 'specialDigivolve'
  | 'dna'
  | 'digiXros'
  | 'burst'
  | 'assembly'
  | 'dual'
  | 'optionColor';

export interface SectionDef {
  id: SectionId;
  label: string;
  /** Card types that offer the section. */
  types: readonly CreatorCardType[];
  /** Fields the section owns (null = section off). */
  fields: readonly (TextField | 'aceEffect' | 'linkDP')[];
  /** Text a freshly enabled section starts with (the first field). */
  template: string;
}

const DIGIMON: readonly CreatorCardType[] = ['Digimon', 'Digimon/Option'];

export const SECTIONS: readonly SectionDef[] = [
  {
    id: 'inherited',
    label: 'Inherited effect',
    types: ['Digimon', 'Digimon/Option', 'Digi-Egg', 'Tamer', 'Option'],
    fields: ['inheritedEffect'],
    template: '[Your Turn] This Digimon gets +1000 DP.',
  },
  {
    id: 'security',
    label: 'Security effect',
    types: ['Digimon', 'Digimon/Option', 'Tamer', 'Option'],
    fields: ['securityEffect'],
    template: '[Security] Play this card without paying the cost.',
  },
  {
    id: 'rule',
    label: 'Rule text',
    types: CARD_TYPES,
    fields: ['rule'],
    template: '[Rule] Trait: Also has the [Dragon] trait.',
  },
  {
    id: 'ace',
    label: 'ACE (Overflow)',
    types: DIGIMON,
    fields: ['aceEffect'],
    template: overflowText(4),
  },
  {
    id: 'link',
    label: 'Link',
    types: DIGIMON,
    fields: ['linkRequirement', 'linkEffect', 'linkDP'],
    template: '[Link] [Appmon] trait: Cost 1',
  },
  {
    id: 'specialDigivolve',
    label: 'Special digivolve',
    types: DIGIMON,
    fields: ['specialDigivolve'],
    template: '[Digivolve] [Agumon]: Cost 2',
  },
  {
    id: 'dna',
    label: 'DNA digivolve',
    types: DIGIMON,
    fields: ['dnaDigivolve'],
    template: '[DNA Digivolve] yellow Lv.6 + purple Lv.6 : Cost 0',
  },
  {
    id: 'burst',
    label: 'Burst digivolve',
    types: DIGIMON,
    fields: ['burstDigivolve'],
    template: '＜Burst Digivolve: 0 from [Agumon] by returning 1 [Tai Kamiya] to hand＞',
  },
  // DigiXros and Assembly stand together: a card has one or the other (`EXCLUDES`).
  {
    id: 'digiXros',
    label: 'DigiXros',
    types: DIGIMON,
    fields: ['digiXros'],
    template: '[DigiXros -2] [Shoutmon] × [Ballistamon]',
  },
  {
    id: 'assembly',
    label: 'Assembly',
    types: DIGIMON,
    fields: ['assembly'],
    template: '[Assembly -3] 3 cards with the [Composite] trait',
  },
  {
    id: 'dual',
    label: 'Dual (Option side)',
    types: ['Digimon/Option'],
    // As in the card data: the Option side's effect, then the "[Arts Digivolve]" line.
    fields: ['optionCardEffect', 'dualEffect'],
    template: '[Main] Delete 1 of your opponent’s Digimon with 6000 DP or less.',
  },
  {
    id: 'optionColor',
    label: 'Option colour requirement',
    types: ['Option', 'Digimon/Option'],
    fields: ['optionCardColorRequirement'],
    template: 'Red',
  },
];

/** `Card.dualEffect` of real Dual cards: the Arts digivolve keyword line. */
export const ARTS_DIGIVOLVE = '[Arts Digivolve]';

/** Sections offered for `type`, in editor order. */
export const sectionsFor = (type: CreatorCardType) =>
  SECTIONS.filter((section) => section.types.includes(type));

/** A section is on when its first field is not null. */
export function sectionEnabled(card: Card, id: SectionId): boolean {
  const def = SECTIONS.find((section) => section.id === id)!;
  return card[def.fields[0]!] !== null;
}

/** Sections that rule each other out: turning one on turns the other off (human 2027-01-01). */
const EXCLUDES: Partial<Record<SectionId, SectionId>> = {
  digiXros: 'assembly',
  assembly: 'digiXros',
  inherited: 'link',
  link: 'inherited',
};

/**
 * Turns a section on (template text) or off (all of its fields null). Turning one on turns the
 * section it excludes off.
 */
export function setSection(card: Card, id: SectionId, on: boolean): Card {
  const def = SECTIONS.find((section) => section.id === id)!;
  const other = on ? EXCLUDES[id] : undefined;
  const next: Card = other ? setSection(card, other, false) : { ...card };
  for (const field of def.fields) {
    if (field === 'linkDP') next.linkDP = on ? (card.linkDP ?? 1000) : null;
    else if (!on) next[field] = null;
  }
  if (on) {
    const first = def.fields[0]!;
    if (first !== 'linkDP' && card[first] === null) next[first] = def.template;
    if (id === 'link' && next.linkEffect === null)
      next.linkEffect = '[Your Turn] This Digimon gets +1000 DP.';
    if (id === 'dual' && next.dualEffect === null) next.dualEffect = ARTS_DIGIVOLVE;
  }
  return next;
}

/** What a card type shows (stats and the inputs for them). */
export interface TypeTraits {
  level: boolean;
  stage: boolean;
  attribute: boolean;
  dp: boolean;
  playCost: boolean;
  digivolve: boolean;
}

export function typeTraits(type: string): TypeTraits {
  const digimon = type === 'Digimon' || type === 'Digimon/Option';
  const egg = type === 'Digi-Egg';
  return {
    level: digimon || egg,
    stage: digimon || egg,
    attribute: digimon || egg,
    dp: digimon,
    playCost: !egg,
    digivolve: digimon,
  };
}

/**
 * Card number of every draft (human 2026-11-16): not an input; the custom card database assigns
 * the real one (CUSTOM-001, CUSTOM-002, …) on save (not implemented yet).
 */
export const CUSTOM_CARD_NUMBER_PLACEHOLDER = 'CUSTOM-XXX';

/** The empty card every draft starts from (all optional fields null). */
export const BLANK_CARD: Card = {
  uniqueCardNumber: CUSTOM_CARD_NUMBER_PLACEHOLDER,
  name: '',
  imgUrl: '',
  cardType: 'Digimon',
  color: ['Red'],
  attribute: null,
  cardNumber: CUSTOM_CARD_NUMBER_PLACEHOLDER,
  digivolveConditions: [],
  specialDigivolve: null,
  stage: null,
  digiType: [],
  dp: null,
  playCost: null,
  level: null,
  mainEffect: null,
  inheritedEffect: null,
  aceEffect: null,
  burstDigivolve: null,
  digiXros: null,
  dnaDigivolve: null,
  securityEffect: null,
  rule: null,
  linkDP: null,
  linkEffect: null,
  linkRequirement: null,
  assembly: null,
  dualEffect: null,
  optionCardColorRequirement: null,
  optionCardEffect: null,
  restrictions: null,
  illustrator: null,
  rarity: null,
};

/** A filled sample card per type: what a new card, Reset and a type change start from. */
export function sampleCard(type: CreatorCardType): Card {
  const base = { ...BLANK_CARD, rarity: 'R' as const, illustrator: 'Your Name' };
  switch (type) {
    case 'Digi-Egg':
      return {
        ...base,
        cardType: type,
        name: 'Koromon',
        color: ['Red'],
        level: 2,
        stage: 'In-Training',
        attribute: null,
        digiType: ['Lesser'],
        inheritedEffect:
          '[Your Turn] While this Digimon has 4 or more digivolution cards, it gets +1000 DP.',
        rarity: 'U',
      };
    case 'Tamer':
      return {
        ...base,
        cardType: type,
        name: 'Tai Kamiya',
        color: ['Red'],
        playCost: 2,
        mainEffect: '[Your Turn] All of your Digimon get +1000 DP.',
        securityEffect: '[Security] Play this card without paying the cost.',
      };
    case 'Option':
      return {
        ...base,
        cardType: type,
        name: 'Giga Destroyer',
        color: ['Red'],
        playCost: 3,
        mainEffect: '[Main] Delete up to 2 of your opponent’s Digimon with 4000 DP or less.',
        securityEffect: '[Security] Activate this card’s [Main] effect.',
        rarity: 'U',
      };
    default:
      return {
        ...base,
        cardType: type,
        name: 'Greymon',
        color: ['Red'],
        level: 4,
        stage: 'Champion',
        attribute: 'Vaccine',
        digiType: ['Dinosaur'],
        dp: 4000,
        playCost: 5,
        digivolveConditions: [{ color: 'Red', cost: 2, level: '3' }],
        mainEffect: '[When Digivolving] Delete 1 of your opponent’s Digimon with 3000 DP or less.',
        inheritedEffect: '[Your Turn] This Digimon gets +1000 DP.',
        ...(type === 'Digimon/Option'
          ? {
              name: 'Greymon/Giga Blaster',
              optionCardEffect: SECTIONS.find((s) => s.id === 'dual')!.template,
              dualEffect: ARTS_DIGIVOLVE,
            }
          : {}),
      };
  }
}

/** ASCII `<Keyword>` becomes the data's full-width `＜Keyword＞`, so the keyword pills render. */
export const normalizeMarkup = (text: string) => text.replace(/<([^<>\n]+)>/g, '＜$1＞');

/** `Card.aceEffect` text for an overflow value, in the card data's format. */
export function overflowText(value: number): string {
  return `Overflow ＜-${value}＞`;
}

/** Overflow value of an `aceEffect` text ("Overflow ＜-4＞" → 4), null when there is none. */
export function overflowValue(aceEffect: string | null): number | null {
  if (!aceEffect) return null;
  const match = /-\s*(\d+)/.exec(aceEffect);
  return match ? Number(match[1]) : null;
}

/** One digivolve circle: conditions with the same cost and level share it, one colour each. */
export type DigivolveCircle = DigivolveGroup;
export const digivolveCircles = digivolveGroups;

/** Colours the frame can paint, in card order, at most `MAX_PAINTED_COLORS` (unknown names dropped). */
export function frameColors(colors: readonly string[]): FrameColor[] {
  const known = colors.filter((c): c is FrameColor =>
    (FRAME_COLORS as readonly string[]).includes(c),
  );
  return known.length > 0 ? known.slice(0, MAX_PAINTED_COLORS) : ['White'];
}

/**
 * How much the art must grow to still cover the card (63:88) when it is turned by `degrees` about
 * its centre: no empty corners at any angle; 1 at 0° and ±180°, 88/63 at ±90°.
 */
export function artCover(degrees: number): number {
  const [w, h] = [63, 88];
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
  const cover = Math.max((w * cos + h * sin) / w, (w * sin + h * cos) / h);
  return Number(cover.toFixed(6));
}

/** Name size class of the band: long names shrink. */
export function nameSize(name: string): 'normal' | 'long' | 'xlong' {
  return name.length > 26 ? 'xlong' : name.length > 16 ? 'long' : 'normal';
}

/**
 * Effect text fitting (ADR-092): the size steps every fitted effect text goes through, largest
 * first. The renderer picks the first step at which the text fits (`firstFit`); `data-density`
 * selects the step's size.
 */
export const FIT_STEPS = ['normal', 'dense', 'tight'] as const;
export type FitStep = (typeof FIT_STEPS)[number];

/** Most rendered (wrapped) lines of the main effect block on the card. */
export const MAIN_EFFECT_MAX_LINES = 7;

/** The first step for which `fits` holds; the last step and `ok: false` when none does. */
export function firstFit<T>(
  steps: readonly T[],
  fits: (step: T) => boolean,
): { step: T; ok: boolean } {
  for (const step of steps) if (fits(step)) return { step, ok: true };
  return { step: steps[steps.length - 1]!, ok: false };
}

/**
 * Rendered lines from the vertical centres of a text's line fragments: a fragment more than half a
 * line height below the first fragment of the current line starts a new line (chips on a line sit
 * a little higher or lower than its text, never half a line).
 */
export function countLines(centres: readonly number[], lineHeight: number): number {
  let lines = 0;
  let current = Number.NEGATIVE_INFINITY;
  for (const centre of [...centres].sort((a, b) => a - b)) {
    if (centre - current > lineHeight / 2) {
      lines += 1;
      current = centre;
    }
  }
  return lines;
}

/** The hint at a field whose text does not fit on the card (Save is blocked while one shows). */
export function overflowMessage(field: TextField): string {
  switch (field) {
    case 'mainEffect':
      return `Main effect is too long: at most ${MAIN_EFFECT_MAX_LINES} lines on the card.`;
    case 'inheritedEffect':
      return 'Inherited effect is too long: it does not fit its box on the card.';
    case 'securityEffect':
      return 'Security effect is too long: it does not fit its box on the card.';
    case 'linkRequirement':
      return 'Link requirement is too long: it does not fit its panel on the card.';
    case 'linkEffect':
      return 'Link effect is too long: it does not fit its box on the card.';
    case 'optionCardEffect':
      return 'Option side effect is too long: it does not fit its box on the card.';
    default:
      return 'This text is too long for the card.';
  }
}

/** A stretch of effect tokens set upright or in italics on the card. */
export interface EffectRun {
  italic: boolean;
  tokens: EffectToken[];
}

/**
 * Splits effect tokens into upright and italic runs for the card: text inside ordinary parentheses
 * (reminder text) is italic, the parentheses included, chips inside it too. A "(" counts only with
 * its ")" on the same line; nested pairs belong to the outer one. Unmatched parentheses stay
 * upright.
 */
export function parenRuns(tokens: readonly EffectToken[]): EffectRun[] {
  const runs: EffectRun[] = [];
  const push = (italic: boolean, token: EffectToken) => {
    const last = runs.at(-1);
    if (!last || last.italic !== italic) {
      runs.push({ italic, tokens: [token] });
      return;
    }
    const prev = last.tokens.at(-1);
    if (prev?.type === 'text' && token.type === 'text')
      last.tokens[last.tokens.length - 1] = { type: 'text', text: prev.text + token.text };
    else last.tokens.push(token);
  };
  let line: EffectToken[] = [];
  const flush = () => {
    // Atoms: every parenthesis on its own, everything else as it is.
    const atoms = line.flatMap((token): EffectToken[] =>
      token.type === 'text'
        ? token.text
            .split(/([()])/)
            .filter(Boolean)
            .map((text) => ({ type: 'text', text }))
        : [token],
    );
    const italic = atoms.map(() => false);
    const open: number[] = [];
    atoms.forEach((atom, i) => {
      if (atom.type !== 'text') return;
      if (atom.text === '(') open.push(i);
      else if (atom.text === ')' && open.length > 0) {
        const start = open.pop()!;
        if (open.length === 0) italic.fill(true, start, i + 1);
      }
    });
    atoms.forEach((atom, i) => push(italic[i]!, atom));
    line = [];
  };
  for (const token of tokens) {
    if (token.type === 'br') {
      flush();
      push(false, token);
    } else line.push(token);
  }
  flush();
  return runs;
}
