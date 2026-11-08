import { describe, expect, it } from 'vitest';
import {
  EARLY_EXIT_GRACE_MS,
  INACTIVITY_COUNTDOWN_MS,
  INACTIVITY_NOTICE_MS,
  applyAction,
  createInitialState,
  describeAction,
  isClientAction,
  resultCounts,
  type Action,
  type GameState,
} from '../../src';
import { ctx } from './helpers';

/**
 * Early exits and inactivity (human 2026-11-07, #105, ADR-063 / ADR-064 revisions, ADR-067): the
 * relay-only `forfeit` (a seat left or timed out) and the counting rule of the grace window.
 */

const apply = (state: GameState, action: Action) => applyAction(state, action, ctx);

describe('forfeit (relay-only)', () => {
  it('left / timeout: the other seat wins with that reason', () => {
    expect(
      apply(createInitialState(), { type: 'forfeit', seat: 0, reason: 'left' }).state.result,
    ).toEqual({ winner: 1, reason: 'left' });
    expect(
      apply(createInitialState(), { type: 'forfeit', seat: 1, reason: 'timeout' }).state.result,
    ).toEqual({ winner: 0, reason: 'timeout' });
  });

  it('an existing result stays (same state reference)', () => {
    const s: GameState = { ...createInitialState(), result: { winner: 0, reason: 'admitted' } };
    const r = apply(s, { type: 'forfeit', seat: 0, reason: 'left' });
    expect(r.rejected).toBeUndefined();
    expect(r.state).toBe(s);
  });

  it('rejects an unknown reason', () => {
    const r = apply(createInitialState(), {
      type: 'forfeit',
      seat: 0,
      reason: 'bored',
    } as unknown as Action);
    expect(r.rejected).toBe('bad-reason');
    expect(r.state.result).toBeNull();
  });

  it('a client cannot send it', () => {
    expect(isClientAction({ type: 'forfeit', seat: 0, reason: 'left' })).toBe(false);
    expect(isClientAction({ type: 'forfeit', seat: 1, reason: 'timeout' })).toBe(false);
  });

  it('is logged for the losing seat only when it set the result', () => {
    const s = createInitialState();
    const left: Action = { type: 'forfeit', seat: 1, reason: 'left' };
    expect(describeAction(s, left, apply(s, left).state, ctx)).toEqual({
      kind: 'forfeit',
      reason: 'left',
      seat: 1,
    });
    const timeout: Action = { type: 'forfeit', seat: 0, reason: 'timeout' };
    expect(describeAction(s, timeout, apply(s, timeout).state, ctx)).toEqual({
      kind: 'forfeit',
      reason: 'timeout',
      seat: 0,
    });
    const done: GameState = { ...s, result: { winner: 0, reason: 'surrendered' } };
    expect(describeAction(done, left, apply(done, left).state, ctx)).toBeNull();
  });
});

describe('resultCounts (grace window)', () => {
  const start = 1_000_000;

  it('the constants', () => {
    expect(EARLY_EXIT_GRACE_MS).toBe(120_000);
    expect(INACTIVITY_NOTICE_MS).toBe(120_000);
    expect(INACTIVITY_COUNTDOWN_MS).toBe(60_000);
  });

  it('surrender / left / timeout within 2 minutes of the start: not counted; from then on: counted', () => {
    for (const reason of ['surrendered', 'left', 'timeout'] as const) {
      expect(resultCounts(reason, start, start)).toBe(false);
      expect(resultCounts(reason, start, start + 119_000)).toBe(false);
      expect(resultCounts(reason, start, start + EARLY_EXIT_GRACE_MS - 1)).toBe(false);
      expect(resultCounts(reason, start, start + EARLY_EXIT_GRACE_MS)).toBe(true);
      expect(resultCounts(reason, start, start + 121_000)).toBe(true);
    }
  });

  it('before the game really started (no start time): not counted', () => {
    for (const reason of ['surrendered', 'left', 'timeout'] as const)
      expect(resultCounts(reason, null, start)).toBe(false);
  });

  it('an admitted finishing blow always counts', () => {
    expect(resultCounts('admitted', start, start + 1)).toBe(true);
    expect(resultCounts('admitted', null, start)).toBe(true);
  });
});
