import { describe, expect, it } from 'vitest';
import {
  CUSTOM_CARD_NUMBER_PLACEHOLDER,
  FIT_STEPS,
  MAIN_EFFECT_MAX_LINES,
  artCover,
  countLines,
  digivolveCircles,
  firstFit,
  frameColors,
  nameSize,
  normalizeMarkup,
  overflowText,
  overflowValue,
  parenRuns,
  sampleCard,
  sectionEnabled,
  sectionsFor,
  overflowMessage,
  setSection,
} from '../../src/components/features/customCard/customCardModel';

describe('custom card model', () => {
  it('offers Digi-Eggs the inherited effect and the rule text only', () => {
    expect(sectionsFor('Digi-Egg').map((s) => s.id)).toEqual(['inherited', 'rule']);
  });

  it('sections toggle on with a template and off to null', () => {
    const on = setSection(sampleCard('Digimon'), 'link', true);
    expect(sectionEnabled(on, 'link')).toBe(true);
    expect(on.linkDP).toBe(1000);
    expect(on.linkEffect).not.toBeNull();
    const off = setSection(on, 'link', false);
    expect(off).toMatchObject({ linkRequirement: null, linkEffect: null, linkDP: null });
  });

  it('DigiXros stands directly above Assembly', () => {
    const ids = sectionsFor('Digimon').map((s) => s.id);
    expect(ids.indexOf('assembly')).toBe(ids.indexOf('digiXros') + 1);
  });

  it('DigiXros and Assembly exclude each other: turning one on turns the other off', () => {
    const xros = setSection(sampleCard('Digimon'), 'digiXros', true);
    expect(sectionEnabled(xros, 'digiXros')).toBe(true);
    const assembly = setSection(xros, 'assembly', true);
    expect(sectionEnabled(assembly, 'assembly')).toBe(true);
    expect(assembly.digiXros).toBeNull();
    const back = setSection(assembly, 'digiXros', true);
    expect(sectionEnabled(back, 'digiXros')).toBe(true);
    expect(back.assembly).toBeNull();
    // turning one off leaves the other off; other sections are untouched
    expect(setSection(back, 'digiXros', false)).toMatchObject({ digiXros: null, assembly: null });
    const link = setSection(setSection(back, 'link', true), 'assembly', true);
    expect(sectionEnabled(link, 'link')).toBe(true);
  });

  it('Inherited effect and Link exclude each other', () => {
    const sample = sampleCard('Digimon');
    const link = setSection(setSection(sample, 'inherited', true), 'link', true);
    expect(sectionEnabled(link, 'link')).toBe(true);
    expect(link.inheritedEffect).toBeNull();
    const inherited = setSection(link, 'inherited', true);
    expect(sectionEnabled(inherited, 'inherited')).toBe(true);
    expect(inherited).toMatchObject({ linkRequirement: null, linkEffect: null, linkDP: null });
    // a type without a Link section is not disturbed
    expect(sectionEnabled(setSection(sampleCard('Tamer'), 'inherited', true), 'inherited')).toBe(
      true,
    );
  });

  it('ASCII keyword brackets become the data format', () => {
    expect(normalizeMarkup('<Blocker> and <De-Digivolve 1>')).toBe(
      '＜Blocker＞ and ＜De-Digivolve 1＞',
    );
    expect(normalizeMarkup('a < b')).toBe('a < b');
  });

  it('overflow text round-trips', () => {
    expect(overflowText(4)).toBe('Overflow ＜-4＞');
    expect(overflowValue('Overflow ＜-4＞')).toBe(4);
    expect(overflowValue(null)).toBeNull();
  });

  it('conditions with equal cost and level share one circle', () => {
    expect(
      digivolveCircles([
        { color: 'Blue', cost: 3, level: '4' },
        { color: 'Green', cost: 3, level: '4' },
        { color: 'Green', cost: 2, level: '4' },
      ]),
    ).toEqual([
      { cost: 3, level: '4', colors: ['Blue', 'Green'] },
      { cost: 2, level: '4', colors: ['Green'] },
    ]);
  });

  // four: a digivolve circle shared by four conditions, cards saved before the limit of three
  it('frame colours drop unknown names and cap at four', () => {
    expect(frameColors(['Unknown'])).toEqual(['White']);
    expect(frameColors(['Red', 'Blue', 'Green', 'Black', 'White'])).toHaveLength(4);
  });

  it('turned art grows just enough to cover the card', () => {
    for (const upright of [0, 180, -180]) expect(artCover(upright)).toBe(1);
    for (const quarter of [90, -90]) expect(artCover(quarter)).toBeCloseTo(88 / 63, 5);
    expect(artCover(-35)).toBe(artCover(35));
    // every corner of the card lies inside the turned, grown art; one of them on its edge
    for (let deg = -180; deg <= 180; deg++) {
      const a = (deg * Math.PI) / 180;
      const k = artCover(deg);
      const reach = [31.5, -31.5].map((x) =>
        Math.max(
          Math.abs(x * Math.cos(a) + 44 * Math.sin(a)) / (31.5 * k),
          Math.abs(-x * Math.sin(a) + 44 * Math.cos(a)) / (44 * k),
        ),
      );
      expect(Math.max(...reach), `${deg}°`).toBeCloseTo(1, 5);
    }
  });

  it('name sizes', () => {
    expect(nameSize('Agumon')).toBe('normal');
    expect(nameSize('Omnimon Zwart Defeat X')).toBe('long');
  });
});

describe('effect text fitting (ADR-092)', () => {
  it('takes the first step that fits, largest first', () => {
    expect(FIT_STEPS).toEqual(['normal', 'dense', 'tight']);
    expect(firstFit(FIT_STEPS, () => true)).toEqual({ step: 'normal', ok: true });
    expect(firstFit(FIT_STEPS, (step) => step !== 'normal')).toEqual({ step: 'dense', ok: true });
    expect(firstFit(FIT_STEPS, (step) => step === 'tight')).toEqual({ step: 'tight', ok: true });
  });

  it('ends at the smallest step, not ok, when nothing fits', () => {
    const tried: string[] = [];
    const result = firstFit(FIT_STEPS, (step) => {
      tried.push(step);
      return false;
    });
    expect(result).toEqual({ step: 'tight', ok: false });
    expect(tried).toEqual(['normal', 'dense', 'tight']);
  });

  it('counts rendered lines from fragment centres', () => {
    expect(countLines([], 20)).toBe(0);
    // one line: text and chips a few px apart
    expect(countLines([10, 12, 8, 11], 20)).toBe(1);
    // three lines, fragments out of order
    expect(countLines([50, 10, 30, 31, 9, 52], 20)).toBe(3);
    // seven wrapped lines of one long text
    expect(
      countLines(
        Array.from({ length: 7 }, (_, i) => 10 + i * 21.5),
        21.5,
      ),
    ).toBe(7);
  });

  it('hints name the field and the line limit', () => {
    expect(MAIN_EFFECT_MAX_LINES).toBe(7);
    expect(overflowMessage('mainEffect')).toBe(
      'Main effect is too long: at most 7 lines on the card.',
    );
    expect(overflowMessage('inheritedEffect')).toMatch(/^Inherited effect is too long/);
  });
});

describe('card number (human 2026-11-16)', () => {
  it('every sample has the CUSTOM-XXX placeholder', () => {
    expect(CUSTOM_CARD_NUMBER_PLACEHOLDER).toBe('CUSTOM-XXX');
    for (const type of ['Digimon', 'Digimon/Option', 'Digi-Egg', 'Tamer', 'Option'] as const) {
      const card = sampleCard(type);
      expect(card.cardNumber).toBe('CUSTOM-XXX');
      expect(card.uniqueCardNumber).toBe('CUSTOM-XXX');
    }
  });
});

describe('parenRuns: text in ordinary parentheses is italic on the card', () => {
  const text = (t: string) => ({ type: 'text', text: t }) as const;
  const chip = { type: 'name', label: 'Agumon' } as const;
  const br = { type: 'br' } as const;

  it('splits a text at its parentheses, which belong to the italic part', () => {
    expect(parenRuns([text('Draw 1. (Once per turn.) Then trash 1.')])).toEqual([
      { italic: false, tokens: [text('Draw 1. ')] },
      { italic: true, tokens: [text('(Once per turn.)')] },
      { italic: false, tokens: [text(' Then trash 1.')] },
    ]);
  });

  it('keeps chips between the parentheses in the italic run', () => {
    expect(parenRuns([text('Gain 1 (if '), chip, text(' is in play) now')])).toEqual([
      { italic: false, tokens: [text('Gain 1 ')] },
      { italic: true, tokens: [text('(if '), chip, text(' is in play)')] },
      { italic: false, tokens: [text(' now')] },
    ]);
  });

  it('nested pairs belong to the outer one', () => {
    expect(parenRuns([text('a (b (c) d) e')])).toEqual([
      { italic: false, tokens: [text('a ')] },
      { italic: true, tokens: [text('(b (c) d)')] },
      { italic: false, tokens: [text(' e')] },
    ]);
  });

  it('unmatched parentheses and pairs across a line break stay upright', () => {
    expect(parenRuns([text('a ) b ( c')])).toEqual([
      { italic: false, tokens: [text('a ) b ( c')] },
    ]);
    expect(parenRuns([text('a (b'), br, text('c) d')])).toEqual([
      { italic: false, tokens: [text('a (b'), br, text('c) d')] },
    ]);
  });

  it('text without parentheses is one upright run; no tokens, no runs', () => {
    expect(parenRuns([text('Draw 1.'), chip])).toEqual([
      { italic: false, tokens: [text('Draw 1.'), chip] },
    ]);
    expect(parenRuns([])).toEqual([]);
  });
});
