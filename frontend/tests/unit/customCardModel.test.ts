import { describe, expect, it } from 'vitest';
import {
  CUSTOM_CARD_NUMBER_PLACEHOLDER,
  FIT_STEPS,
  MAIN_EFFECT_MAX_LINES,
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
  withCardType,
} from '../../src/components/features/customCard/customCardModel';

describe('custom card model', () => {
  it('switching to Tamer clears Digimon-only stats and sections', () => {
    const ace = setSection(sampleCard('Digimon'), 'ace', true);
    const tamer = withCardType(ace, 'Tamer');
    expect(tamer).toMatchObject({
      cardType: 'Tamer',
      dp: null,
      level: null,
      stage: null,
      attribute: null,
      aceEffect: null,
      digivolveConditions: [],
    });
    expect(tamer.playCost).toBe(5);
    // a Digimon's inherited effect is no Tamer inherit: dropped (human 2026-11-16)
    expect(tamer.inheritedEffect).toBeNull();
  });

  it('switching to Digimon fills missing stats with defaults', () => {
    const digimon = withCardType(sampleCard('Option'), 'Digimon');
    expect(digimon.dp).toBe(3000);
    expect(digimon.level).toBe(3);
    expect(digimon.stage).toBe('Rookie');
    expect(digimon.digivolveConditions).toEqual([{ color: 'Red', cost: 1, level: 2 }]);
  });

  it('eggs have no play cost and no security section', () => {
    const egg = withCardType(sampleCard('Tamer'), 'Digi-Egg');
    expect(egg.playCost).toBeNull();
    expect(egg.securityEffect).toBeNull();
    expect(egg.level).toBe(2);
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
        { color: 'Blue', cost: 3, level: 4 },
        { color: 'Green', cost: 3, level: 4 },
        { color: 'Green', cost: 2, level: 4 },
      ]),
    ).toEqual([
      { cost: 3, level: 4, colors: ['Blue', 'Green'] },
      { cost: 2, level: 4, colors: ['Green'] },
    ]);
  });

  it('frame colours drop unknown names and cap at four', () => {
    expect(frameColors(['Unknown'])).toEqual(['White']);
    expect(frameColors(['Red', 'Blue', 'Green', 'Black', 'White'])).toHaveLength(4);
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
  it('every sample and type switch keeps the CUSTOM-XXX placeholder', () => {
    expect(CUSTOM_CARD_NUMBER_PLACEHOLDER).toBe('CUSTOM-XXX');
    for (const type of ['Digimon', 'Digimon/Option', 'Digi-Egg', 'Tamer', 'Option'] as const) {
      const card = sampleCard(type);
      expect(card.cardNumber).toBe('CUSTOM-XXX');
      expect(card.uniqueCardNumber).toBe('CUSTOM-XXX');
      expect(withCardType(card, 'Tamer').cardNumber).toBe('CUSTOM-XXX');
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
