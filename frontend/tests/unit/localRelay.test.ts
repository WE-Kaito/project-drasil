import {
  BLANK_TOKEN_ID,
  CHAT_MAX_LENGTH,
  type ChatMessage,
  type ServerAction,
} from '@drasil/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EFFECT_HIGHLIGHT_CLEAR_MS,
  INDICATOR_CLEAR_MS,
  LocalRelay,
  TARGET_HIGHLIGHT_CLEAR_MS,
  shuffledOrder,
} from '../../src/colyseus/localRelay';
import { CATALOG, setupAction } from './helpers';

const catalog = (id: string) => CATALOG.get(id);

function started() {
  const relay = new LocalRelay();
  const log: ServerAction[] = [];
  relay.onAction((a) => log.push(a));
  const { deck, egg } = setupAction();
  relay.start({ seat: 0, deck, egg, catalog });
  return { relay, log };
}

describe('LocalRelay', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shuffledOrder is a permutation', () => {
    const o = shuffledOrder(50);
    expect([...o].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i));
  });

  it('boots: setup → solo opponent set up → starting player → hand → mulligan prompt, sequenced from 1', () => {
    const { relay, log } = started();
    expect(log.map((a) => [a.type, a.seat])).toEqual([
      ['setup', 0],
      ['setup', 1],
      ['dealStartingHand', 1],
      ['dealSecurity', 1],
      ['createToken', 1],
      ['setStartingPlayer', 0],
      ['dealStartingHand', 0],
      ['setBootStage', 0],
    ]);
    expect(log.map((a) => a.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const s = relay.getSnapshot().state;
    expect(s.bootStage).toBe(2);
    expect(s.turn).toBe(0);
    expect(s.players[0].hand).toHaveLength(5);
    expect(s.players[0].security).toHaveLength(0);
    const uids = (log[0] as Extract<ServerAction, { type: 'setup' }>).uids;
    expect(new Set(uids).size).toBe(22);
  });

  it('the solo opponent gets the same deck with its own uids and shuffle, hand, security and a blank token', () => {
    const { relay, log } = started();
    const own = log[0] as Extract<ServerAction, { type: 'setup' }>;
    const theirs = log[1] as Extract<ServerAction, { type: 'setup' }>;
    expect(theirs.deck).toEqual(own.deck);
    expect(theirs.egg).toEqual(own.egg);
    expect(theirs.uids.some((u) => own.uids.includes(u))).toBe(false);
    const p1 = relay.getSnapshot().state.players[1];
    expect(p1.hand).toHaveLength(5);
    expect(p1.security).toHaveLength(5);
    expect(p1.eggDeck).toHaveLength(own.egg.length);
    expect(p1.deck).toHaveLength(own.deck.length - 10);
    expect(p1.battleArea.map((st) => st.cards[0]!.cardId)).toEqual([BLANK_TOKEN_ID]);
    // the opponent never mulligans: the own decision deals only the own security
    relay.decideMulligan(false);
    const after = relay.getSnapshot().state;
    expect(after.players[0].security).toHaveLength(5);
    expect(after.players[1].security).toHaveLength(5);
  });

  it('mulligan NO deals security and starts; YES reshuffles first', () => {
    const a = started();
    a.relay.decideMulligan(false);
    expect(a.log.slice(8).map((x) => x.type)).toEqual(['dealSecurity', 'setBootStage']);
    expect(a.relay.getSnapshot().state).toMatchObject({ bootStage: 3, phase: 'BREEDING', turn: 0 });
    const b = started();
    b.relay.decideMulligan(true);
    expect(b.log.slice(8).map((x) => x.type)).toEqual(['mulligan', 'dealSecurity', 'setBootStage']);
    expect(b.relay.getSnapshot().state.players[0].security).toHaveLength(5);
  });

  it('resolves randomness and ids into client actions; drops rejected and foreign-seat actions', () => {
    const { relay, log } = started();
    relay.decideMulligan(false);
    relay.sendAction({ type: 'shuffle', seat: 0, zone: 'deck' });
    const shuffle = log.at(-1) as Extract<ServerAction, { type: 'shuffle' }>;
    expect(shuffle.order).toHaveLength(10);
    relay.sendAction({ type: 'createToken', seat: 0, tokenId: 'BT14-018-Amon-TOKEN' });
    expect((log.at(-1) as Extract<ServerAction, { type: 'createToken' }>).uid).toMatch(
      /[0-9a-f-]{36}/,
    );
    const n = log.length;
    relay.sendAction({ type: 'toggleSuspend', seat: 0, stackId: 'nope' });
    relay.sendAction({ type: 'draw', seat: 1 });
    expect(log).toHaveLength(n);
  });

  it('draw in DRAW → nextPhase after 920 ms', () => {
    const { relay, log } = started();
    relay.decideMulligan(false);
    relay.sendAction({ type: 'nextPhase', seat: 0 }); // BREEDING → MAIN
    relay.sendAction({ type: 'setMemory', seat: 0, value: -1 });
    relay.sendAction({ type: 'nextPhase', seat: 0 }); // pass → solo opponent
    vi.advanceTimersByTime(5000);
    const s = relay.getSnapshot().state;
    expect(s).toMatchObject({ turn: 0, phase: 'DRAW', memory: 3 });
    relay.sendAction({ type: 'draw', seat: 0 });
    vi.advanceTimersByTime(900);
    expect(relay.getSnapshot().state.phase).toBe('DRAW');
    vi.advanceTimersByTime(30);
    expect(relay.getSnapshot().state.phase).toBe('BREEDING');
    expect(log.at(-1)).toMatchObject({ type: 'nextPhase', seat: 0 });
  });

  it('clears indicators after 3.5 s and effect highlights after 2.6 s', () => {
    const { relay } = started();
    relay.decideMulligan(false);
    const [a, b] = relay.getSnapshot().state.players[0].hand;
    relay.sendAction({
      type: 'addIndicator',
      seat: 0,
      fromCardId: a!.uid,
      toCardId: b!.uid,
      kind: 'effect',
    });
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'effect' });
    vi.advanceTimersByTime(EFFECT_HIGHLIGHT_CLEAR_MS);
    expect(relay.getSnapshot().state.highlights).toHaveLength(0);
    expect(relay.getSnapshot().state.indicators).toHaveLength(1);
    vi.advanceTimersByTime(INDICATOR_CLEAR_MS - EFFECT_HIGHLIGHT_CLEAR_MS);
    expect(relay.getSnapshot().state.indicators).toHaveLength(0);
  });

  it('re-triggering an effect at 1.5 s restarts its full 2.6 s; the first timer clears nothing', () => {
    const { relay } = started();
    relay.decideMulligan(false);
    const [a] = relay.getSnapshot().state.players[0].hand;
    const add = { type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'effect' } as const;
    relay.sendAction(add);
    vi.advanceTimersByTime(1500);
    relay.sendAction(add);
    vi.advanceTimersByTime(EFFECT_HIGHLIGHT_CLEAR_MS - 1500 + 1); // past the first deadline
    expect(relay.getSnapshot().state.highlights).toEqual([{ cardId: a!.uid, kind: 'effect' }]);
    vi.advanceTimersByTime(1500 - 2); // 1 ms before 1.5 + 2.6 s
    expect(relay.getSnapshot().state.highlights).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(relay.getSnapshot().state.highlights).toHaveLength(0);
  });

  it('re-triggering a target restarts its full 3.5 s', () => {
    const { relay } = started();
    relay.decideMulligan(false);
    const [a] = relay.getSnapshot().state.players[0].hand;
    const add = { type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'target' } as const;
    relay.sendAction(add);
    vi.advanceTimersByTime(1500);
    relay.sendAction(add);
    vi.advanceTimersByTime(TARGET_HIGHLIGHT_CLEAR_MS - 1);
    expect(relay.getSnapshot().state.highlights).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(relay.getSnapshot().state.highlights).toHaveLength(0);
  });

  it('the effect clear of a card never takes its later target highlight', () => {
    const { relay } = started();
    relay.decideMulligan(false);
    const [a] = relay.getSnapshot().state.players[0].hand;
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'effect' });
    vi.advanceTimersByTime(1000);
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'target' });
    vi.advanceTimersByTime(EFFECT_HIGHLIGHT_CLEAR_MS - 1000);
    expect(relay.getSnapshot().state.highlights).toEqual([{ cardId: a!.uid, kind: 'target' }]);
    vi.advanceTimersByTime(1000 + TARGET_HIGHLIGHT_CLEAR_MS - EFFECT_HIGHLIGHT_CLEAR_MS);
    expect(relay.getSnapshot().state.highlights).toHaveLength(0);
  });

  it('a new effect on another card gets its own full timer; the old one clears nothing', () => {
    const { relay, log } = started();
    relay.decideMulligan(false);
    const [a, b] = relay.getSnapshot().state.players[0].hand;
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'effect' });
    vi.advanceTimersByTime(1000);
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: b!.uid, kind: 'effect' });
    const n = log.length;
    vi.advanceTimersByTime(EFFECT_HIGHLIGHT_CLEAR_MS - 1000);
    expect(relay.getSnapshot().state.highlights).toEqual([{ cardId: b!.uid, kind: 'effect' }]);
    expect(log).toHaveLength(n); // the stale clear is not even broadcast
    vi.advanceTimersByTime(1000);
    expect(relay.getSnapshot().state.highlights).toHaveLength(0);
    expect(log.at(-1)).toMatchObject({ type: 'clearHighlight', cardId: b!.uid, kind: 'effect' });
  });

  it('effect and target on different cards run concurrently, each on its own timer', () => {
    const { relay } = started();
    relay.decideMulligan(false);
    const [a, b] = relay.getSnapshot().state.players[0].hand;
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'effect' });
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: b!.uid, kind: 'target' });
    vi.advanceTimersByTime(EFFECT_HIGHLIGHT_CLEAR_MS);
    expect(relay.getSnapshot().state.highlights).toEqual([{ cardId: b!.uid, kind: 'target' }]);
    vi.advanceTimersByTime(TARGET_HIGHLIGHT_CLEAR_MS - EFFECT_HIGHLIGHT_CLEAR_MS);
    expect(relay.getSnapshot().state.highlights).toHaveLength(0);
  });

  it('a new game cancels the pending clears of the old one', () => {
    const { relay, log } = started();
    relay.decideMulligan(false);
    const [a] = relay.getSnapshot().state.players[0].hand;
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'effect' });
    const { deck, egg } = setupAction();
    relay.start({ seat: 0, deck, egg, catalog });
    relay.decideMulligan(false);
    // the new game's highlight on the same uid would be cut by a leaked timer of the old one
    relay.sendAction({ type: 'addHighlight', seat: 0, cardId: a!.uid, kind: 'effect' });
    vi.advanceTimersByTime(EFFECT_HIGHLIGHT_CLEAR_MS - 1);
    expect(relay.getSnapshot().state.highlights).toHaveLength(1);
    relay.stop();
    const n = log.length;
    vi.advanceTimersByTime(10_000);
    expect(log).toHaveLength(n);
    expect(relay.getSnapshot().state.highlights).toHaveLength(1);
  });

  it('stop cancels pending timers', () => {
    const { relay } = started();
    relay.decideMulligan(false);
    const [a, b] = relay.getSnapshot().state.players[0].hand;
    relay.sendAction({
      type: 'addIndicator',
      seat: 0,
      fromCardId: a!.uid,
      toCardId: b!.uid,
      kind: 'effect',
    });
    relay.stop();
    vi.advanceTimersByTime(10_000);
    expect(relay.getSnapshot().state.indicators).toHaveLength(1);
  });
});

describe('LocalRelay chat (ADR-045)', () => {
  it('echoes a valid message to the local seat: trimmed, stamped with seat, time and id', () => {
    const { relay, log } = started();
    const chat: ChatMessage[] = [];
    relay.onChat((m) => chat.push(m));
    const n = log.length;
    expect(relay.sendChat('  hello  ')).toBe(true);
    expect(chat).toEqual([
      { id: expect.any(String), seat: 0, text: 'hello', at: expect.any(Number) },
    ]);
    // chat never enters the action stream
    expect(log).toHaveLength(n);
  });

  it('rejects empty and too long messages without an echo', () => {
    const relay = new LocalRelay();
    const chat: ChatMessage[] = [];
    const off = relay.onChat((m) => chat.push(m));
    expect(relay.sendChat('   ')).toBe(false);
    expect(relay.sendChat('x'.repeat(CHAT_MAX_LENGTH + 1))).toBe(false);
    expect(chat).toHaveLength(0);
    off();
    relay.sendChat('after unsubscribe');
    expect(chat).toHaveLength(0);
  });
});
