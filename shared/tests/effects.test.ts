import { describe, expect, it } from 'vitest';
import {
  EFFECT_TIMINGS,
  KEYWORD_EXPLANATIONS,
  KEYWORD_SLUGS,
  TRAITS,
  cardTraits,
  explainKeyword,
  isTrait,
  keywordRulingsUrl,
  keywordSlug,
  tokenizeEffect,
  type EffectToken,
} from '../src';

const one = (text: string): EffectToken => {
  const tokens = tokenizeEffect(text);
  expect(tokens).toHaveLength(1);
  return tokens[0]!;
};

describe('data lists', () => {
  it('the 24 old timings incl. the old typo, and the 2 added for newer cards', () => {
    expect(EFFECT_TIMINGS).toHaveLength(26);
    expect(EFFECT_TIMINGS.slice(24)).toEqual(['When Moving', "Start of Opponent's Turn"]);
    expect(EFFECT_TIMINGS).toContain("Enf of Opponent's Turn");
  });

  it('trait list verbatim', () => {
    expect(TRAITS).toHaveLength(222);
    expect(TRAITS[0]).toBe('Rookie');
    expect(TRAITS.at(-1)).toBe('Zaxon');
    expect(isTrait('Royal Knight')).toBe(true);
    expect(isTrait('royal knight')).toBe(false);
  });

  it('42 explanations and 38 slugs', () => {
    expect(KEYWORD_EXPLANATIONS).toHaveLength(42);
    expect(KEYWORD_SLUGS).toHaveLength(38);
  });
});

describe('tokenizeEffect: square brackets', () => {
  it('plain text only', () => {
    expect(tokenizeEffect('Draw 1.')).toEqual([{ type: 'text', text: 'Draw 1.' }]);
  });

  it('empty text → no tokens', () => {
    expect(tokenizeEffect('')).toEqual([]);
  });

  it('timing → blue chip', () => {
    expect(one('[On Play]')).toEqual({ type: 'timing', label: 'On Play', variant: 'blue' });
  });

  // timings of newer cards, not in the old list (human 2026-12-29, #157)
  it.each(['When Moving', "Start of Opponent's Turn"])('%s timing → blue chip', (label) => {
    expect(one(`[${label}]`)).toEqual({ type: 'timing', label, variant: 'blue' });
  });

  it.each(['Hand', 'Breeding', 'Trash', 'Once Per Turn', 'Twice Per Turn'])(
    '%s timing → pink chip',
    (label) => {
      expect(one(`[${label}]`)).toEqual({ type: 'timing', label, variant: 'pink' });
    },
  );

  // today's card data writes the location in curly brackets (human 2026-12-29, #157)
  it.each(['Hand', 'Breeding', 'Trash', 'Security'])('{%s} location → pink chip', (label) => {
    expect(one(`{${label}}`)).toEqual({ type: 'timing', label, variant: 'pink' });
  });

  it('a location chip inside a text, the bracket timing after it stays blue', () => {
    expect(tokenizeEffect('{Hand} [Counter] ＜Blocker＞ x')).toMatchObject([
      { type: 'timing', label: 'Hand', variant: 'pink' },
      { type: 'text', text: ' ' },
      { type: 'timing', label: 'Counter', variant: 'blue' },
      { type: 'text', text: ' ' },
      { type: 'keyword', label: 'Blocker' },
      { type: 'text', text: ' x' },
    ]);
  });

  it.each(['Once Per Turn', 'Twice Per Turn'])('(%s) limit → pink chip', (label) => {
    expect(one(`(${label})`)).toEqual({ type: 'timing', label, variant: 'pink' });
  });

  it('a limit chip between timings; any other parenthesis stays plain text', () => {
    expect(tokenizeEffect('[On Play] (Once Per Turn) Draw 1. (Rule text.)')).toEqual([
      { type: 'timing', label: 'On Play', variant: 'blue' },
      { type: 'text', text: ' ' },
      { type: 'timing', label: 'Once Per Turn', variant: 'pink' },
      { type: 'text', text: ' Draw 1. (Rule text.)' },
    ]);
  });

  it('any other curly bracket stays plain text', () => {
    expect(tokenizeEffect('{Deck} a {} b')).toEqual([{ type: 'text', text: '{Deck} a {} b' }]);
  });

  it('the typo timing is still a timing', () => {
    expect(one("[Enf of Opponent's Turn]")).toMatchObject({ type: 'timing' });
  });

  it('Security is a timing, not a trait', () => {
    expect(one('[Security]')).toMatchObject({ type: 'timing', label: 'Security' });
  });

  it('[Rule] → rule chip', () => {
    expect(one('[Rule]')).toEqual({ type: 'rule', label: 'Rule' });
  });

  it('trait', () => {
    expect(one('[Royal Knight]')).toEqual({ type: 'trait', label: 'Royal Knight' });
  });

  it.each(['DigiXros -2', 'Burst Digivolve', 'DNA Digivolve', 'Link'])('%s → special', (label) => {
    expect(one(`[${label}]`)).toEqual({ type: 'special', label });
  });

  it.each(['Digivolve', 'App Fusion', 'Arts Digivolve', 'Assembly -3', 'Assembly', 'Assembly +1'])(
    '%s → evolution',
    (label) => {
      expect(one(`[${label}]`)).toEqual({ type: 'evolution', label });
    },
  );

  it('Assembly with trailing text is a card name', () => {
    expect(one('[Assembly -3 x]')).toEqual({ type: 'name', label: 'Assembly -3 x' });
  });

  it('anything else → card name', () => {
    expect(one('[Guilmon]')).toEqual({ type: 'name', label: 'Guilmon' });
  });

  it('text around chips', () => {
    expect(tokenizeEffect('[Main] Play 1 [Guilmon] now.')).toEqual([
      { type: 'timing', label: 'Main', variant: 'blue' },
      { type: 'text', text: ' Play 1 ' },
      { type: 'name', label: 'Guilmon' },
      { type: 'text', text: ' now.' },
    ]);
  });

  it('no nesting: the first ] closes the bracket', () => {
    expect(tokenizeEffect('[a [b] c]')).toEqual([
      { type: 'name', label: 'a [b' },
      { type: 'text', text: ' c]' },
    ]);
  });

  it('empty brackets stay text', () => {
    expect(tokenizeEffect('[]')).toEqual([{ type: 'text', text: '[]' }]);
  });
});

describe('tokenizeEffect: angle brackets', () => {
  it('full-width keyword → pill with explanation and Rulings link', () => {
    expect(one('＜Blocker＞')).toEqual({
      type: 'keyword',
      label: 'Blocker',
      explanation: 'This Digimon can block in the blocker timing',
      url: 'https://digimoncardgame.fandom.com/wiki/Blocker#Rulings',
    });
  });

  it('ASCII <x> passes through as text', () => {
    expect(tokenizeEffect('<Blocker>')).toEqual([{ type: 'text', text: '<Blocker>' }]);
  });

  it('・ passes through as text', () => {
    expect(tokenizeEffect('・Draw 1.')).toEqual([{ type: 'text', text: '・Draw 1.' }]);
  });

  it('keyword without an entry: empty explanation and empty slug', () => {
    expect(one('＜Foo 1＞')).toEqual({
      type: 'keyword',
      label: 'Foo 1',
      explanation: '',
      url: 'https://digimoncardgame.fandom.com/wiki/#Rulings',
    });
  });
});

describe('keywords', () => {
  it('Blast DNA matches before Blast', () => {
    expect(keywordSlug('Blast DNA Digivolve')).toBe('Blast_DNA_Digivolve');
    expect(keywordSlug('Blast Digivolve')).toBe('Blast_Digivolve');
  });

  it('Security covers Security Attack', () => {
    expect(explainKeyword('Security Attack +1')).toBe(
      'This Digimon checks X additional/fewer security card(s).',
    );
    expect(keywordSlug('Security Attack -1')).toBe('Security_Attack');
  });

  it.each(['Ascension', 'Detach', 'Engage', 'Guard'])(
    '%s: explanation but no slug (old gap)',
    (keyword) => {
      expect(explainKeyword(keyword)).not.toBe('');
      expect(keywordSlug(keyword)).toBe('');
      expect(keywordRulingsUrl(keyword)).toBe('https://digimoncardgame.fandom.com/wiki/#Rulings');
    },
  );

  it('prefix match: Armor Purge, Ice Armor, Material Save, Mind Link', () => {
    expect(keywordSlug('Armor Purge')).toBe('Armor_Purge');
    expect(keywordSlug('Ice Armor')).toBe('Ice_Armor');
    expect(keywordSlug('Material Save')).toBe('Material_Save');
    expect(keywordSlug('Mind Link')).toBe('Mind_Link');
  });

  it('De-Digivolve and Draw with numbers', () => {
    expect(keywordSlug('De-Digivolve 1')).toBe('De-Digivolve');
    expect(explainKeyword('Draw 2')).toBe('Draw X card(s) from your deck.');
  });

  it('case-sensitive', () => {
    expect(explainKeyword('blocker')).toBe('');
  });
});

describe('tokenizeEffect: line breaks', () => {
  it('"\\n" → br between text tokens', () => {
    expect(tokenizeEffect('a\nb')).toEqual([
      { type: 'text', text: 'a' },
      { type: 'br' },
      { type: 'text', text: 'b' },
    ]);
  });

  it('blank lines keep both breaks', () => {
    expect(tokenizeEffect('a\n\nb').filter((t) => t.type === 'br')).toHaveLength(2);
  });

  it('break right after a chip', () => {
    expect(tokenizeEffect('[Main]\nx')).toEqual([
      { type: 'timing', label: 'Main', variant: 'blue' },
      { type: 'br' },
      { type: 'text', text: 'x' },
    ]);
  });
});

describe('tokenizeEffect: DNA pre-pass', () => {
  it('lowercase colour words and "all" become emoji', () => {
    expect(tokenizeEffect('[DNA Digivolve] red Lv.4 + all Lv.4 : Cost 0')).toEqual([
      { type: 'special', label: 'DNA Digivolve' },
      { type: 'text', text: ' 🔴 Lv.4 + 🌈 Lv.4 : Cost 0' },
    ]);
  });

  it('only whole space-separated words are replaced', () => {
    expect(tokenizeEffect('[DNA Digivolve] Red reds blue,')).toEqual([
      { type: 'special', label: 'DNA Digivolve' },
      { type: 'text', text: ' Red reds blue,' },
    ]);
  });

  it('no pre-pass when the text does not start with [DNA Digivolve]', () => {
    expect(tokenizeEffect('x red')).toEqual([{ type: 'text', text: 'x red' }]);
  });
});

describe('tokenizeEffect: Burst Digivolve pre-pass', () => {
  it('chip, then substring(17, length - 1) tokenized', () => {
    expect(tokenizeEffect('＜Burst Digivolve: 0 from [Guilmon]＞')).toEqual([
      { type: 'burst-chip', label: 'Burst Digivolve' },
      { type: 'text', text: ' 0 from ' },
      { type: 'name', label: 'Guilmon' },
    ]);
  });

  it('cuts the last character even when it is not ＞ (old behaviour)', () => {
    expect(tokenizeEffect('＜Burst Digivolve: abc')).toEqual([
      { type: 'burst-chip', label: 'Burst Digivolve' },
      { type: 'text', text: ' ab' },
    ]);
  });
});

describe('tokenizeEffect: BT19-100 workaround', () => {
  const bt19 =
    "[Opponent's Turn] When an opponent's Digimon attacks, if all of your Digimon and Tamers have the [Main] x";

  it('the first chip gets the pink variant', () => {
    expect(tokenizeEffect(bt19)[0]).toEqual({
      type: 'timing',
      label: "Opponent's Turn",
      variant: 'pink',
    });
  });

  it('a location in curly brackets before it does not take the workaround', () => {
    expect(tokenizeEffect(`{Security} ${bt19}`).slice(0, 3)).toEqual([
      { type: 'timing', label: 'Security', variant: 'pink' },
      { type: 'text', text: ' ' },
      { type: 'timing', label: "Opponent's Turn", variant: 'pink' },
    ]);
  });

  it('later chips are unaffected', () => {
    expect(tokenizeEffect(bt19).find((t) => t.type === 'timing' && t.label === 'Main')).toEqual({
      type: 'timing',
      label: 'Main',
      variant: 'blue',
    });
  });

  it('without the marker the first chip stays blue', () => {
    expect(tokenizeEffect("[Opponent's Turn] x")[0]).toMatchObject({ variant: 'blue' });
  });
});

// the card list's own traits besides the fixed list (human 2026-12-31, #159)
describe('tokenizeEffect: traits of the card list', () => {
  const traits = cardTraits([
    { digiType: ['Bagra Army', ' Galaxy ', ''] },
    { digiType: ['Bagra Army', 'Main'] },
  ]);

  it('cardTraits: every declared trait once, trimmed, no empty one', () => {
    expect([...traits].sort()).toEqual(['Bagra Army', 'Galaxy', 'Main']);
  });

  it('a card list trait is a trait chip, without the list a name chip', () => {
    expect(tokenizeEffect('[Bagra Army]', traits)).toEqual([
      { type: 'trait', label: 'Bagra Army' },
    ]);
    expect(tokenizeEffect('[Bagra Army]')).toEqual([{ type: 'name', label: 'Bagra Army' }]);
  });

  it('the fixed list still counts, a timing stays a timing, other words stay names', () => {
    expect(tokenizeEffect('[Royal Knight] [Main] [Agumon]', traits)).toEqual([
      { type: 'trait', label: 'Royal Knight' },
      { type: 'text', text: ' ' },
      { type: 'timing', label: 'Main', variant: 'blue' },
      { type: 'text', text: ' ' },
      { type: 'name', label: 'Agumon' },
    ]);
  });

  it('also inside a Burst Digivolve text', () => {
    expect(tokenizeEffect('＜Burst Digivolve: [Galaxy] x＞', traits)).toContainEqual({
      type: 'trait',
      label: 'Galaxy',
    });
  });
});
