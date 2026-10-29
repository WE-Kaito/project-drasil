import { describe, expect, it } from 'vitest';
import {
  EFFECT_HIGHLIGHT_CLEAR_MS,
  INDICATOR_CLEAR_MS,
  TARGET_HIGHLIGHT_CLEAR_MS,
  createInitialState,
  timedClearApplies,
  timedClearFor,
  type GameState,
} from '../../src';

const at = (patch: Partial<GameState>): GameState => ({ ...createInitialState(), ...patch });

describe('timedClearFor', () => {
  it('an effect highlight clears its own card + kind after 2.6 s, keyed by both', () => {
    expect(timedClearFor({ type: 'addHighlight', seat: 0, cardId: 'a', kind: 'effect' })).toEqual({
      key: 'highlight:effect:a',
      delayMs: EFFECT_HIGHLIGHT_CLEAR_MS,
      action: { type: 'clearHighlight', seat: 0, cardId: 'a', kind: 'effect' },
    });
    expect(EFFECT_HIGHLIGHT_CLEAR_MS).toBe(2600);
  });
  it('a target highlight ("Target Card", dialogs only, #77) after 3.5 s', () => {
    expect(timedClearFor({ type: 'addHighlight', seat: 1, cardId: 'a', kind: 'target' })).toEqual({
      key: 'highlight:target:a',
      delayMs: TARGET_HIGHLIGHT_CLEAR_MS,
      action: { type: 'clearHighlight', seat: 1, cardId: 'a', kind: 'target' },
    });
    expect(TARGET_HIGHLIGHT_CLEAR_MS).toBe(3500);
  });
  it('an indicator after 3.5 s, keyed by its id', () => {
    expect(
      timedClearFor({
        type: 'addIndicator',
        seat: 0,
        id: 'i1',
        fromCardId: 'a',
        toCardId: 'b',
        kind: 'effect',
      }),
    ).toEqual({
      key: 'indicator:i1',
      delayMs: INDICATOR_CLEAR_MS,
      action: { type: 'clearIndicator', seat: 0, id: 'i1' },
    });
  });
  it('other actions schedule nothing', () => {
    expect(timedClearFor({ type: 'clearIndicators', seat: 0 })).toBeNull();
    expect(timedClearFor({ type: 'clearHighlight', seat: 0, cardId: 'a' })).toBeNull();
  });
});

describe('timedClearApplies', () => {
  const s = at({
    highlights: [
      { cardId: 'a', kind: 'target' },
      { cardId: 'b', kind: 'effect' },
    ],
    indicators: [{ id: 'i1', fromCardId: 'a', toCardId: 'b', kind: 'effect' }],
  });
  it('only while that card + kind is highlighted', () => {
    expect(
      timedClearApplies(s, { type: 'clearHighlight', seat: 0, cardId: 'b', kind: 'effect' }),
    ).toBe(true);
    expect(
      timedClearApplies(s, { type: 'clearHighlight', seat: 0, cardId: 'a', kind: 'effect' }),
    ).toBe(false);
  });
  it('only while the indicator exists', () => {
    expect(timedClearApplies(s, { type: 'clearIndicator', seat: 0, id: 'i1' })).toBe(true);
    expect(timedClearApplies(s, { type: 'clearIndicator', seat: 0, id: 'i2' })).toBe(false);
  });
});
