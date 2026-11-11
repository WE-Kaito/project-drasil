import { createInitialState, describeAction } from '@drasil/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { changedSlices, useGameStore } from '../../src/state/gameStore';
import { ctx, play, seq, setupAction } from './helpers';

const store = () => useGameStore.getState();

function boot() {
  store().init({ seat: 0, ctx, describe: describeAction });
  const actions = [
    setupAction(),
    { type: 'dealStartingHand', seat: 0 } as const,
    { type: 'dealSecurity', seat: 0 } as const,
    { type: 'setBootStage', seat: 0, stage: 3 } as const,
  ];
  actions.forEach((a, i) => store().applyServerAction(seq(a, i + 1)));
}

describe('gameStore per-zone slices', () => {
  beforeEach(boot);

  it('boots into hand / deck / security slices', () => {
    expect(store().hand).toHaveLength(5);
    expect(store().security).toHaveLength(5);
    expect(store().deck).toHaveLength(10);
    expect(store().seq).toBe(4);
  });

  it('a draw replaces only hand and deck; every other slice keeps its reference', () => {
    const before = { ...store() };
    store().applyServerAction(seq({ type: 'draw', seat: 0 }, 5));
    const after = store();
    expect(after.hand).not.toBe(before.hand);
    expect(after.deck).not.toBe(before.deck);
    for (const k of [
      'trash',
      'security',
      'eggDeck',
      'reveal',
      'battleArea',
      'breedingArea',
      'indicators',
      'highlights',
      'stackInfo',
      'memory',
      'phase',
    ] as const)
      expect(after[k], k).toBe(before[k]);
  });

  it('a battle-area change keeps untouched stacks and their info objects', () => {
    const [a, b] = store().hand;
    store().applyServerAction(
      seq({ type: 'moveCard', seat: 0, uid: a!.uid, to: { kind: 'newStack' } }, 5),
    );
    store().applyServerAction(
      seq({ type: 'moveCard', seat: 0, uid: b!.uid, to: { kind: 'newStack' } }, 6),
    );
    const first = store().battleArea[0]!;
    const info = store().stackInfo[first.id];
    expect(info?.dp).toBe(3000);
    store().applyServerAction(
      seq({ type: 'toggleSuspend', seat: 0, stackId: store().battleArea[1]!.id }, 7),
    );
    expect(store().battleArea[0]).toBe(first);
    expect(store().stackInfo[first.id]).toBe(info);
    expect(store().battleArea[1]!.suspended).toBe(true);
  });

  it('an indicator touches only the indicators slice', () => {
    const before = { ...store() };
    const [x, y] = store().hand;
    store().applyServerAction(
      seq(
        {
          type: 'addIndicator',
          seat: 0,
          id: 'i1',
          fromCardId: x!.uid,
          toCardId: y!.uid,
          kind: 'effect',
        },
        5,
      ),
    );
    expect(store().indicators).toHaveLength(1);
    expect(store().hand).toBe(before.hand);
    expect(store().battleArea).toBe(before.battleArea);
    expect(store().stackInfo).toBe(before.stackInfo);
  });

  it('ignores stale or duplicate sequence numbers', () => {
    const hand = store().hand;
    store().applyServerAction(seq({ type: 'draw', seat: 0 }, 4));
    expect(store().hand).toBe(hand);
  });

  it('keeps the seq but not the state when the client reducer rejects', () => {
    const before = store().game;
    store().applyServerAction(seq({ type: 'toggleSuspend', seat: 0, stackId: 'nope' }, 5));
    expect(store().game).toBe(before);
    expect(store().seq).toBe(5);
  });

  it('appends a structured log entry per described action, none for silent ones', () => {
    store().applyServerAction(seq({ type: 'draw', seat: 0 }, 5));
    expect(store().log.at(-1)).toMatchObject({
      seq: 5,
      entry: { kind: 'draw', count: 1, seat: 0 },
    });
    // the room's time (ADR-084) is the line's time
    store().applyServerAction({ ...seq({ type: 'draw', seat: 0 }, 6), at: 1234 });
    expect(store().log.at(-1)).toMatchObject({ seq: 6, at: 1234 });
    const n = store().log.length;
    // a no-op (no highlight to clear) logs nothing
    store().applyServerAction(seq({ type: 'clearHighlight', seat: 0, cardId: 'nope' }, 7));
    expect(store().log).toHaveLength(n);
    store().appendLog({ kind: 'mulligan', taken: false });
    expect(store().log.at(-1)).toMatchObject({
      seq: 0,
      entry: { kind: 'mulligan', taken: false, seat: 0 },
    });
  });
});

describe('gameStore: choose mode batch (ADR-052)', () => {
  beforeEach(boot);
  it('one moveCards → one log line naming every card, hand and trash slices replaced', () => {
    const uids = store()
      .hand.slice(0, 3)
      .map((c) => c.uid);
    const n = store().log.length;
    const deck = store().deck;
    store().applyServerAction(
      seq(
        {
          type: 'moveCards',
          seat: 0,
          uids,
          to: { kind: 'pile', zone: 'trash', position: 'top' },
        },
        5,
      ),
    );
    expect(store().log).toHaveLength(n + 1);
    expect(store().log.at(-1)).toMatchObject({ seq: 5, entry: { kind: 'moveMany' } });
    expect(store().trash.map((c) => c.uid)).toEqual(uids);
    expect(store().deck).toBe(deck);
  });
});

describe('gameStore opponent stack info', () => {
  it("the other seat's stacks get their own badges; the own info keeps its reference", () => {
    store().init({ seat: 1, ctx, describe: describeAction });
    [setupAction(), { type: 'dealStartingHand', seat: 0 } as const].forEach((a, i) =>
      store().applyServerAction(seq(a, i + 1)),
    );
    const own = store().stackInfo;
    const [a] = store().game.players[0].hand;
    store().applyServerAction(
      seq({ type: 'moveCard', seat: 0, uid: a!.uid, to: { kind: 'newStack' } }, 3),
    );
    const stack = store().game.players[0].battleArea[0]!;
    expect(store().oppStackInfo[stack.id]?.dp).toBe(3000);
    expect(store().stackInfo).toBe(own);
    const info = store().oppStackInfo;
    store().applyServerAction(seq({ type: 'draw', seat: 0 }, 4));
    expect(store().oppStackInfo).toBe(info);
  });
});

describe('changedSlices', () => {
  it('is empty for an unchanged state', () => {
    const s = play([setupAction()]);
    expect(changedSlices(s, s, 0, ctx)).toEqual({});
  });

  it('reports the gauge that changed', () => {
    const s = play([setupAction()], createInitialState());
    const n = play([{ type: 'setMemory', seat: 0, value: 3 }], s);
    expect(changedSlices(s, n, 0, ctx)).toEqual({ memory: 3 });
  });
});

describe('gameStore spectator updates (ADR-081)', () => {
  it('applies a redacted patch: only the touched slices change, the room line is logged; setSeat flips', async () => {
    const { applyAction, redactForSpectator, redactLogEntry, spectatorPatch } =
      await import('@drasil/shared');
    // the room's full game after the boot burst, as a spectator receives it
    boot();
    const full = store().game;
    const view = redactForSpectator(full, ctx);
    store().init({ seat: 0, ctx, snapshot: { seq: 4, state: view } });
    const before = { ...store() };
    const draw = { type: 'draw', seat: 0 } as const;
    const next = applyAction(full, draw, ctx).state;
    const entry = describeAction(full, draw, next, ctx);
    store().applySpectatorUpdate({
      seq: 5,
      action: draw,
      patch: spectatorPatch(view, redactForSpectator(next, ctx)),
      entry: entry && redactLogEntry(entry),
    });
    const after = store();
    expect(after.seq).toBe(5);
    expect(after.hand).toHaveLength(6);
    expect(after.hand.every((c) => c.cardId === 'HIDDEN')).toBe(true);
    for (const k of ['trash', 'security', 'battleArea', 'memory', 'indicators'] as const)
      expect(after[k], k).toBe(before[k]);
    expect(after.log.at(-1)?.entry).toMatchObject({ kind: 'draw', seat: 0 });
    // a stale update is ignored
    store().applySpectatorUpdate({
      seq: 5,
      action: draw,
      patch: { players: [{}, {}], rest: {} },
      entry: null,
    });
    expect(store().log).toHaveLength(after.log.length);
    // "Swap perspective": the other seat's slices
    store().setSeat(1);
    expect(store().seat).toBe(1);
    expect(store().hand).toBe(store().game.players[1].hand);
  });
});
