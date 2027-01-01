import { describe, expect, it } from 'vitest';
import {
  FALLBACK_CARD,
  applyAction,
  createInitialState,
  describeAction,
  logEntryText,
  plainText,
  redactLogEntry,
  HIDDEN_CARD_ID,
  type Action,
  type Card,
  type GameState,
  type LogEntry,
  type ReducerContext,
} from '../src';

const card = (id: string, over: Partial<Card> = {}): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  name: `Card ${id}`,
  cardType: 'Digimon',
  ...over,
});

const CATALOG = new Map<string, Card>([
  ['D1', card('D1', { name: 'Guilmon' })],
  ['D2', card('D2', { name: 'Growlmon' })],
  ['E1', card('E1', { name: 'Gigimon', cardType: 'Digi-Egg' })],
  ['APP', card('APP', { name: 'Dokamon', stage: 'Stnd./Appmon', linkEffect: '[Link] DP +1000' })],
  ['T1', card('T1', { name: 'Takato', cardType: 'Tamer' })],
]);
const ctx: ReducerContext = { catalog: (id) => CATALOG.get(id) };

/** 20 deck cards (D1 × 10, D2 × 8, APP, T1) + 2 eggs in list order; uids "u0".. */
function setup(seat: 0 | 1 = 0): Extract<Action, { type: 'setup' }> {
  const deck = [...Array<string>(10).fill('D1'), ...Array<string>(8).fill('D2'), 'APP', 'T1'];
  const egg = ['E1', 'E1'];
  return {
    type: 'setup',
    seat,
    deck,
    egg,
    uids: [...deck, ...egg].map((_, i) => `${seat === 0 ? 'u' : 'o'}${i}`),
    deckOrder: deck.map((_, i) => i),
    eggOrder: egg.map((_, i) => i),
  };
}

function play(actions: Action[], from: GameState = createInitialState()): GameState {
  let s = from;
  for (const a of actions) {
    const r = applyAction(s, a, ctx);
    if (r.rejected) throw new Error(`${a.type} rejected: ${r.rejected}`);
    s = r.state;
  }
  return s;
}

const booted = () =>
  play([
    setup(),
    { type: 'dealStartingHand', seat: 0 },
    { type: 'dealSecurity', seat: 0 },
    { type: 'setBootStage', seat: 0, stage: 3 },
  ]);

function on(state: GameState, action: Action): LogEntry | null {
  return describeAction(state, action, play([action], state), ctx);
}

const named = (uid: string, cardId: string, name: string) => ({
  uid,
  cardId,
  name,
  owner: 0,
  hidden: false,
});
/** Hidden from the other seat, identity kept for the owner. */
const hidden = (uid: string) => ({ uid, hidden: true, owner: 0, cardId: expect.any(String) });

describe('describeAction (structured log entries)', () => {
  const s = booted();
  const p = s.players[0];

  it('draw: seat and count, no card', () => {
    expect(on(s, { type: 'draw', seat: 0 })).toEqual({ kind: 'draw', count: 1, seat: 0 });
    expect(on(s, { type: 'draw', seat: 0, count: 2 })).toMatchObject({ count: 2 });
  });

  it('hatch: the egg moves egg deck → breeding, named', () => {
    expect(on(s, { type: 'hatch', seat: 0 })).toEqual({
      kind: 'move',
      seat: 0,
      card: named(s.players[0].eggDeck[0]!.uid, 'E1', 'Gigimon'),
      extra: 0,
      from: { zone: 'eggDeck' },
      to: { zone: 'breeding' },
    });
  });

  it('hand → battle area names the card (face up afterwards)', () => {
    const uid = p.hand[0]!.uid;
    expect(on(s, { type: 'moveCard', seat: 0, uid, to: { kind: 'newStack' } })).toMatchObject({
      kind: 'move',
      card: named(uid, 'D1', 'Guilmon'),
      from: { zone: 'hand' },
      to: { zone: 'battleArea' },
    });
  });

  it('hidden cards keep identity + owner and are flagged: hand → deck bottom, face-down security → hand', () => {
    const h = p.hand[0]!.uid;
    expect(
      on(s, {
        type: 'moveCard',
        seat: 0,
        uid: h,
        to: { kind: 'pile', zone: 'deck', position: 'bottom' },
      }),
    ).toMatchObject({
      card: hidden(h),
      from: { zone: 'hand' },
      to: { zone: 'deck', end: 'bottom' },
    });
    const sec = p.security[0]!.uid;
    expect(
      on(s, {
        type: 'moveCard',
        seat: 0,
        uid: sec,
        to: { kind: 'pile', zone: 'hand', position: 'top' },
      }),
    ).toMatchObject({
      card: hidden(sec),
      from: { zone: 'security', end: 'top' },
      to: { zone: 'hand' },
    });
    const lower = p.security[2]!.uid;
    expect(
      on(s, {
        type: 'moveCard',
        seat: 0,
        uid: lower,
        to: { kind: 'pile', zone: 'trash', position: 'top' },
      }),
    ).toMatchObject({
      card: named(lower, p.security[2]!.cardId, expect.any(String)),
      from: { zone: 'security', end: 'bottom' },
    });
  });

  it('security drop buttons: security top/bottom with the chosen face', () => {
    const uid = p.hand[0]!.uid;
    expect(
      on(s, {
        type: 'moveCard',
        seat: 0,
        uid,
        to: { kind: 'pile', zone: 'security', position: 'bottom' },
        faceUp: false,
      }),
    ).toMatchObject({ card: hidden(uid), to: { zone: 'security', end: 'bottom' }, faceUp: false });
    expect(
      on(s, {
        type: 'moveCard',
        seat: 0,
        uid,
        to: { kind: 'pile', zone: 'security', position: 'top' },
        faceUp: true,
      }),
    ).toMatchObject({
      card: named(uid, 'D1', 'Guilmon'),
      to: { zone: 'security', end: 'top' },
      faceUp: true,
    });
  });

  it('deck utilities: reveal top / bottom, mill, top to security, shuffles', () => {
    expect(on(s, { type: 'revealFromDeck', seat: 0, position: 'top' })).toMatchObject({
      kind: 'move',
      card: named(p.deck[0]!.uid, p.deck[0]!.cardId, expect.any(String)),
      from: { zone: 'deck' },
      to: { zone: 'reveal' },
    });
    expect(on(s, { type: 'revealFromDeck', seat: 0, position: 'bottom' })).toMatchObject({
      card: { uid: p.deck.at(-1)!.uid },
      from: { zone: 'deck', end: 'bottom' },
    });
    expect(on(s, { type: 'deckTopToTrash', seat: 0 })).toMatchObject({
      card: { uid: p.deck[0]!.uid },
      from: { zone: 'deck' },
      to: { zone: 'trash' },
    });
    expect(on(s, { type: 'deckTopToSecurity', seat: 0 })).toEqual({
      kind: 'deckTopToSecurity',
      seat: 0,
    });
    expect(on(s, { type: 'securityTopToReveal', seat: 0 })).toMatchObject({
      card: named(p.security[0]!.uid, p.security[0]!.cardId, expect.any(String)),
      from: { zone: 'security' },
      to: { zone: 'reveal' },
    });
    for (const zone of ['deck', 'security', 'eggDeck'] as const) {
      const n = s.players[0][zone].length;
      expect(
        on(s, {
          type: 'shuffle',
          seat: 0,
          zone,
          order: Array.from({ length: n }, (_, i) => n - 1 - i),
        }),
      ).toEqual({ kind: 'shuffle', zone, seat: 0 });
    }
  });

  it('memory: old and new value from the acting seat', () => {
    const m = play([{ type: 'setMemory', seat: 0, value: 2 }], s);
    expect(on(m, { type: 'setMemory', seat: 0, value: -3 })).toEqual({
      kind: 'memory',
      seat: 0,
      from: 2,
      to: -3,
    });
    // seat 1 reads the gauge mirrored
    expect(on(m, { type: 'setMemory', seat: 1, value: 4 })).toEqual({
      kind: 'memory',
      seat: 1,
      from: -2,
      to: 4,
    });
  });

  it('flip carries the new face (#40) and names the card', () => {
    const uid = p.hand[0]!.uid;
    expect(on(s, { type: 'flip', seat: 0, uid })).toEqual({
      kind: 'flip',
      seat: 0,
      card: named(uid, 'D1', 'Guilmon'),
      at: { zone: 'hand' },
      faceUp: true,
    });
  });

  it('effect highlights: hand cards named, face-down security hidden', () => {
    const uid = p.hand[0]!.uid;
    expect(on(s, { type: 'addHighlight', seat: 0, cardId: uid, kind: 'effect' })).toEqual({
      kind: 'highlight',
      seat: 0,
      card: named(uid, 'D1', 'Guilmon'),
      at: { zone: 'hand' },
      highlight: 'effect',
    });
    const sec = p.security[0]!.uid;
    expect(on(s, { type: 'addHighlight', seat: 0, cardId: sec, kind: 'effect' })).toMatchObject({
      card: hidden(sec),
      at: { zone: 'security', end: 'top' },
      highlight: 'effect',
    });
    // a card of the other seat is not found among the actor's cards: no line
    expect(on(s, { type: 'addHighlight', seat: 0, cardId: 'nope', kind: 'effect' })).toBeNull();
  });

  it('target highlights ("Target Card", dialogs only, #77): a trash card named, its place', () => {
    const uid = p.hand[0]!.uid;
    const t = play(
      [{ type: 'moveCard', seat: 0, uid, to: { kind: 'pile', zone: 'trash', position: 'top' } }],
      s,
    );
    expect(on(t, { type: 'addHighlight', seat: 0, cardId: uid, kind: 'target' })).toEqual({
      kind: 'highlight',
      seat: 0,
      card: named(uid, 'D1', 'Guilmon'),
      at: { zone: 'trash' },
      highlight: 'target',
    });
  });

  it('target highlights on the other seat (human 2026-11-05, #92): hidden unless face up', () => {
    const t = play(
      [setup(1), { type: 'dealStartingHand', seat: 1 }, { type: 'dealSecurity', seat: 1 }],
      s,
    );
    const theirs = t.players[1];
    const handUid = theirs.hand[0]!.uid;
    // seat 0 targets a face-down opponent hand card: placed, never named for seat 0
    expect(on(t, { type: 'addHighlight', seat: 0, cardId: handUid, kind: 'target' })).toEqual({
      kind: 'highlight',
      seat: 0,
      card: {
        uid: handUid,
        cardId: theirs.hand[0]!.cardId,
        name: expect.any(String),
        owner: 1,
        hidden: true,
      },
      at: { zone: 'hand' },
      highlight: 'target',
    });
    const secUid = theirs.security[0]!.uid;
    expect(on(t, { type: 'addHighlight', seat: 0, cardId: secUid, kind: 'target' })).toMatchObject({
      card: { uid: secUid, owner: 1, hidden: true },
      at: { zone: 'security' },
    });
    // a face-up opponent card (trash) is named
    const trashed = play(
      [
        {
          type: 'moveCard',
          seat: 1,
          uid: handUid,
          to: { kind: 'pile', zone: 'trash', position: 'top' },
        },
      ],
      t,
    );
    expect(
      on(trashed, { type: 'addHighlight', seat: 0, cardId: handUid, kind: 'target' }),
    ).toMatchObject({ card: { uid: handUid, owner: 1, hidden: false }, at: { zone: 'trash' } });
    // the reducer keeps the highlight (no seat check on the target card)
    expect(
      play([{ type: 'addHighlight', seat: 0, cardId: handUid, kind: 'target' }], t).highlights,
    ).toEqual([{ cardId: handUid, kind: 'target' }]);
    // Activate Effect stays own-cards only: no line for an opponent card
    expect(on(t, { type: 'addHighlight', seat: 0, cardId: handUid, kind: 'effect' })).toBeNull();
  });

  it('token and mulligan', () => {
    expect(
      on(s, { type: 'createToken', seat: 0, tokenId: 'BT14-018-Amon-TOKEN', uid: 't1' }),
    ).toMatchObject({ kind: 'token', card: { uid: 't1', cardId: 'BT14-018-Amon-TOKEN' } });
    const pre = play([setup(), { type: 'dealStartingHand', seat: 0 }]);
    expect(
      on(pre, { type: 'mulligan', seat: 0, order: Array.from({ length: 20 }, (_, i) => 19 - i) }),
    ).toEqual({ kind: 'mulligan', taken: true, seat: 0 });
  });

  it('stack moves (slice + count), under / onto targets, training, links', () => {
    const [a, b, c] = p.hand;
    const sid = `s-${a!.uid}`;
    const field = play(
      [
        { type: 'moveCard', seat: 0, uid: a!.uid, to: { kind: 'newStack' } },
        {
          type: 'moveCard',
          seat: 0,
          uid: b!.uid,
          to: { kind: 'stack', stackId: sid, position: 'top' },
        },
      ],
      s,
    );
    expect(
      on(field, {
        type: 'moveStack',
        seat: 0,
        stackId: sid,
        sliceIndex: 1,
        to: { kind: 'pile', zone: 'trash', position: 'top' },
      }),
    ).toMatchObject({
      kind: 'move',
      card: { uid: b!.uid, name: b!.cardId === 'D1' ? 'Guilmon' : 'Growlmon' },
      extra: 1,
      from: { zone: 'battleArea' },
      to: { zone: 'trash' },
    });
    expect(
      on(field, {
        type: 'moveCard',
        seat: 0,
        uid: c!.uid,
        to: { kind: 'stack', stackId: sid, position: 'bottom' },
      }),
    ).toMatchObject({ to: { zone: 'battleArea', under: true } });
    expect(on(field, { type: 'training', seat: 0, stackId: sid })).toMatchObject({
      kind: 'training',
      card: { uid: b!.uid },
    });
    // the appmon (APP) from the deck: draw it into the hand, attach it to the stack
    const appUid = field.players[0].deck.find((x) => x.cardId === 'APP')!.uid;
    const withApp = play(
      [
        {
          type: 'moveCard',
          seat: 0,
          uid: appUid,
          to: { kind: 'pile', zone: 'hand', position: 'top' },
        },
      ],
      field,
    );
    expect(on(withApp, { type: 'attachLinked', seat: 0, uid: appUid, stackId: sid })).toMatchObject(
      {
        kind: 'move',
        // linked cards lie face up: named
        card: named(appUid, 'APP', 'Dokamon'),
        from: { zone: 'hand' },
        to: { zone: 'link' },
      },
    );
  });

  it('the other seat: hidden cards carry identity, owner 1 and the flag (the view hides them)', () => {
    const o = play([setup(1), { type: 'dealStartingHand', seat: 1 }], s);
    const card = o.players[1].hand[0]!;
    expect(
      on(o, {
        type: 'moveCard',
        seat: 1,
        uid: card.uid,
        to: { kind: 'pile', zone: 'deck', position: 'bottom' },
      }),
    ).toMatchObject({
      seat: 1,
      card: { uid: card.uid, cardId: card.cardId, owner: 1, hidden: true },
    });
  });

  it('no-ops return null (since ADR-084 only actions that change nothing visible)', () => {
    // nothing suspended
    expect(on(s, { type: 'unsuspendAll', seat: 0 })).toBeNull();
    // the same boot stage again
    expect(on(s, { type: 'setBootStage', seat: 0, stage: 3 })).toBeNull();
    // no highlight to clear
    expect(on(s, { type: 'clearHighlight', seat: 0, cardId: 'nope' })).toBeNull();
  });
});

describe('describeAction: choose mode batches (ADR-052)', () => {
  const s = booted();
  const p = s.players[0];

  it('moveCards: one entry, every card with its origin in the applied order, viewer-aware', () => {
    const [h0, h1] = [p.hand[0]!.uid, p.hand[1]!.uid];
    const toTrash = play(
      [
        {
          type: 'moveCards',
          seat: 0,
          uids: [h0, h1],
          to: { kind: 'pile', zone: 'trash', position: 'top' },
        },
      ],
      s,
    );
    // Trash → deck bottom: the cards were face up before, so they stay named.
    expect(
      on(toTrash, {
        type: 'moveCards',
        seat: 0,
        uids: [h1, h0],
        to: { kind: 'pile', zone: 'deck', position: 'bottom' },
      }),
    ).toEqual({
      kind: 'moveMany',
      seat: 0,
      cards: [
        { card: named(h1, p.hand[1]!.cardId, expect.any(String)), from: { zone: 'trash' } },
        { card: named(h0, p.hand[0]!.cardId, expect.any(String)), from: { zone: 'trash' } },
      ],
      to: { zone: 'deck', end: 'bottom' },
    });
    // Hand → deck bottom: face down before and after, hidden from the other seat.
    expect(
      on(s, {
        type: 'moveCards',
        seat: 0,
        uids: [h0, h1],
        to: { kind: 'pile', zone: 'deck', position: 'bottom' },
      }),
    ).toMatchObject({
      kind: 'moveMany',
      cards: [
        { card: hidden(h0), from: { zone: 'hand' } },
        { card: hidden(h1), from: { zone: 'hand' } },
      ],
    });
  });

  it('flipCards: one entry with each card, its place and new face', () => {
    const [h0, h1] = [p.hand[0]!.uid, p.hand[1]!.uid];
    const field = play(
      [
        { type: 'moveCard', seat: 0, uid: h0, to: { kind: 'newStack' } },
        { type: 'moveCard', seat: 0, uid: h1, to: { kind: 'newStack' } },
        { type: 'flip', seat: 0, uid: h1 },
      ],
      s,
    );
    expect(on(field, { type: 'flipCards', seat: 0, uids: [h0, h1] })).toMatchObject({
      kind: 'flipMany',
      seat: 0,
      cards: [
        { card: { uid: h0, hidden: false }, at: { zone: 'battleArea' }, faceUp: false },
        { card: { uid: h1, hidden: false }, at: { zone: 'battleArea' }, faceUp: true },
      ],
    });
  });

  it('unknown uid: no line', () => {
    expect(describeAction(s, { type: 'flipCards', seat: 0, uids: ['nope'] }, s, ctx)).toBeNull();
  });
});

describe('describeAction: attack / effect indicators (human 2026-10-27)', () => {
  // Seat 0: Guilmon (u-hand[0]) in the battle area; seat 1: a hand, security and one battle card.
  const base = play(
    [setup(1), { type: 'dealStartingHand', seat: 1 }, { type: 'dealSecurity', seat: 1 }],
    booted(),
  );
  const mine = base.players[0].hand[0]!.uid;
  const theirs = base.players[1].hand[0]!.uid;
  const s = play(
    [
      { type: 'moveCard', seat: 0, uid: mine, to: { kind: 'newStack' } },
      { type: 'moveCard', seat: 1, uid: theirs, to: { kind: 'newStack' } },
    ],
    base,
  );
  const add = (toCardId: string, kind: 'attack' | 'effect', fromCardId = mine): Action => ({
    type: 'addIndicator',
    seat: 0,
    id: 'i1',
    fromCardId,
    toCardId,
    kind,
  });
  const source = named(mine, 'D1', 'Guilmon');

  it('attack on an opponent Digimon names both cards', () => {
    const t = s.players[1].battleArea[0]!.cards[0]!;
    expect(on(s, add(t.uid, 'attack'))).toEqual({
      kind: 'indicator',
      seat: 0,
      indicator: 'attack',
      source,
      target: { card: { uid: t.uid, cardId: t.cardId, name: 'Guilmon', owner: 1, hidden: false } },
    });
  });

  it('attack on the security stack as a whole', () => {
    expect(on(s, add('zone:1:security', 'attack'))).toEqual({
      kind: 'indicator',
      seat: 0,
      indicator: 'attack',
      source,
      target: { zone: 'security', owner: 1 },
    });
  });

  it('effect on a trash or a battle area as a whole, either seat', () => {
    expect(on(s, add('zone:0:trash', 'effect'))).toMatchObject({
      indicator: 'effect',
      target: { zone: 'trash', owner: 0 },
    });
    expect(on(s, add('zone:1:battleArea', 'effect'))).toMatchObject({
      target: { zone: 'battleArea', owner: 1 },
    });
  });

  it('face-down targets are hidden with their owner (opponent hand, own security)', () => {
    const oppHand = s.players[1].hand[0]!.uid;
    expect(on(s, add(oppHand, 'effect'))).toMatchObject({
      target: { card: { uid: oppHand, owner: 1, hidden: true } },
    });
    const sec = s.players[0].security[0]!.uid;
    expect(on(s, add(sec, 'effect'))).toMatchObject({ target: { card: hidden(sec) } });
  });

  it('unknown source or target: no line; the timed clear of one arrow is not logged', () => {
    expect(on(s, add('zone:1:security', 'attack', 'nope'))).toBeNull();
    expect(on(s, add('nope', 'effect'))).toBeNull();
    const withOne = play([add('zone:1:security', 'attack')], s);
    expect(on(withOne, { type: 'clearIndicator', seat: 0, id: 'i1' })).toBeNull();
    // "clear all" is logged since ADR-084 (only while there is an arrow)
    expect(on(withOne, { type: 'clearIndicators', seat: 0 })).toEqual({
      kind: 'clearIndicators',
      count: 1,
      seat: 0,
    });
    expect(on(s, { type: 'clearIndicators', seat: 0 })).toBeNull();
  });
});

describe('describeAction: game end and rematch (human 2026-11-07, ADR-063)', () => {
  const s = createInitialState();

  it('finishing blow, objection, admission, surrender and rematch are logged for the acting seat', () => {
    expect(on(s, { type: 'finishingBlow', seat: 0 })).toEqual({ kind: 'finishingBlow', seat: 0 });
    expect(on(s, { type: 'objectFinishingBlow', seat: 1 })).toEqual({
      kind: 'objectFinishingBlow',
      seat: 1,
    });
    expect(on(s, { type: 'admitDefeat', seat: 1 })).toEqual({ kind: 'admitDefeat', seat: 1 });
    expect(on(s, { type: 'surrender', seat: 0 })).toEqual({ kind: 'surrender', seat: 0 });
    expect(on(s, { type: 'resetGame', seat: 1 })).toEqual({ kind: 'rematch', seat: 1 });
  });
});

describe('describeAction: full visible log (human 2026-11-11, ADR-084)', () => {
  it('game start: setup and the security / starting hand deals stay silent (revision 2026-11-11); boot stage and starting player are lines', () => {
    const s0 = createInitialState();
    expect(on(s0, setup())).toBeNull();
    const s1 = play([setup()]);
    expect(on(s1, { type: 'dealSecurity', seat: 0 })).toBeNull();
    const s2 = play([{ type: 'dealSecurity', seat: 0 }], s1);
    expect(on(s2, { type: 'dealStartingHand', seat: 0 })).toBeNull();
    expect(on(s2, { type: 'setBootStage', seat: 0, stage: 2 })).toEqual({
      kind: 'bootStage',
      stage: 2,
      seat: 0,
    });
    // the line belongs to the chosen seat, whoever the relay acted for
    expect(on(s0, { type: 'setStartingPlayer', seat: 0, startingPlayer: 1 })).toEqual({
      kind: 'startingPlayer',
      seat: 1,
    });
  });

  const s = booted();
  const uid = s.players[0].hand[0]!.uid;
  const onBoard = play([{ type: 'moveCard', seat: 0, uid, to: { kind: 'newStack' } }], s);
  const stack = onBoard.players[0].battleArea[0]!;

  it('suspend / unsuspend name the top card; unsuspend all counts the stacks', () => {
    expect(on(onBoard, { type: 'toggleSuspend', seat: 0, stackId: stack.id })).toEqual({
      kind: 'suspend',
      seat: 0,
      card: named(uid, 'D1', 'Guilmon'),
      at: { zone: 'battleArea' },
      suspended: true,
    });
    const tilted = play([{ type: 'toggleSuspend', seat: 0, stackId: stack.id }], onBoard);
    expect(on(tilted, { type: 'toggleSuspend', seat: 0, stackId: stack.id })).toMatchObject({
      kind: 'suspend',
      suspended: false,
    });
    // auto-SICK on play (#119) keeps a SICK stack suspended under "Unsuspend All": clear it first
    const healthy = play([{ type: 'clearModifiers', seat: 0, uid }], tilted);
    expect(on(healthy, { type: 'unsuspendAll', seat: 0 })).toEqual({
      kind: 'unsuspendAll',
      count: 1,
      seat: 0,
    });
  });

  it('set modifiers: the new values (colours only when changed); a no-op is silent', () => {
    const printed = onBoard.players[0].battleArea[0]!.cards[0]!.modifiers.colors;
    const modifiers = { plusDp: 2000, plusSecurityAttacks: 1, keywords: ['Rush'], colors: printed };
    expect(on(onBoard, { type: 'setModifiers', seat: 0, uid, modifiers })).toEqual({
      kind: 'modify',
      seat: 0,
      card: named(uid, 'D1', 'Guilmon'),
      at: { zone: 'battleArea' },
      plusDp: 2000,
      plusSecurityAttacks: 1,
      keywords: ['Rush'],
    });
    const colors = printed.includes('Blue') ? ['Purple'] : ['Blue'];
    const recoloured = { plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors };
    expect(
      on(onBoard, { type: 'setModifiers', seat: 0, uid, modifiers: recoloured }),
    ).toMatchObject({ kind: 'modify', colors });
    const same = onBoard.players[0].battleArea[0]!.cards[0]!.modifiers;
    expect(on(onBoard, { type: 'setModifiers', seat: 0, uid, modifiers: same })).toBeNull();
  });

  it('clear modifiers names the card; nothing to clear is silent', () => {
    // auto-SICK on play (#119): the card has a marker to clear
    expect(on(onBoard, { type: 'clearModifiers', seat: 0, uid })).toEqual({
      kind: 'clearModifiers',
      seat: 0,
      card: named(uid, 'D1', 'Guilmon'),
      at: { zone: 'battleArea' },
    });
    const cleared = play([{ type: 'clearModifiers', seat: 0, uid }], onBoard);
    expect(on(cleared, { type: 'clearModifiers', seat: 0, uid })).toBeNull();
  });

  it('modifiers of a hidden hand card stay hidden from the other seat and spectators', () => {
    const h = s.players[0].hand[1]!.uid;
    const colors = s.players[0].hand[1]!.modifiers.colors;
    const modifiers = { plusDp: 1000, plusSecurityAttacks: 0, keywords: [], colors };
    const entry = on(s, { type: 'setModifiers', seat: 0, uid: h, modifiers })!;
    expect(entry).toMatchObject({ card: hidden(h), at: { zone: 'hand' } });
    const redacted = redactLogEntry(entry, (u) => `a-${u}`);
    expect(redacted).toMatchObject({ card: { uid: `a-${h}`, cardId: HIDDEN_CARD_ID, name: '' } });
    // a face-down stack top (suspend) is redacted the same way
    const faceDown = play(
      [{ type: 'moveCard', seat: 0, uid: h, to: { kind: 'newStack' }, faceUp: false }],
      s,
    );
    const st = faceDown.players[0].battleArea.at(-1)!;
    const tilt = redactLogEntry(on(faceDown, { type: 'toggleSuspend', seat: 0, stackId: st.id })!);
    expect(tilt).toMatchObject({ kind: 'suspend', card: { cardId: HIDDEN_CARD_ID, hidden: true } });
  });

  it('next phase: the new phase; from MAIN the turn passes', () => {
    // booted(): turn 0, phase BREEDING (initial)
    expect(on(s, { type: 'nextPhase', seat: 0 })).toEqual({
      kind: 'phase',
      phase: 'MAIN',
      turnPassed: false,
      seat: 0,
    });
    const main = play(
      [
        { type: 'nextPhase', seat: 0 },
        { type: 'setMemory', seat: 0, value: -1 },
      ],
      s,
    );
    expect(on(main, { type: 'nextPhase', seat: 0 })).toEqual({
      kind: 'phase',
      phase: 'UNSUSPEND',
      turnPassed: true,
      seat: 0,
    });
  });

  it('pass turn: the turn passes; the memory change only when it gave the opponent 3', () => {
    // booted(): turn 0, phase BREEDING, memory 0
    expect(on(s, { type: 'passTurn', seat: 0 })).toEqual({
      kind: 'phase',
      phase: 'UNSUSPEND',
      turnPassed: true,
      memory: { from: 0, to: -3 },
      seat: 0,
    });
    const negative = play([{ type: 'setMemory', seat: 0, value: -2 }], s);
    expect(on(negative, { type: 'passTurn', seat: 0 })).toEqual({
      kind: 'phase',
      phase: 'UNSUSPEND',
      turnPassed: true,
      seat: 0,
    });
  });

  it('claimed turn (ADR-067 revision): its own line, the memory change like a passed turn', () => {
    expect(on(s, { type: 'claimTurn', seat: 0 })).toEqual({
      kind: 'turnClaimed',
      memory: { from: 0, to: -3 },
      seat: 0,
    });
    const negative = play([{ type: 'setMemory', seat: 0, value: -2 }], s);
    expect(on(negative, { type: 'claimTurn', seat: 0 })).toEqual({ kind: 'turnClaimed', seat: 0 });
  });

  it('attack phase steps and their end; the same step again is silent', () => {
    expect(on(s, { type: 'setAttackPhase', seat: 0, step: 'WHEN_ATTACKING' })).toEqual({
      kind: 'attackPhase',
      step: 'WHEN_ATTACKING',
      seat: 0,
    });
    const attacking = play([{ type: 'setAttackPhase', seat: 0, step: 'COUNTER_BLOCK' }], s);
    expect(on(attacking, { type: 'setAttackPhase', seat: 0, step: 'COUNTER_BLOCK' })).toBeNull();
    expect(on(attacking, { type: 'setAttackPhase', seat: 0, step: null })).toEqual({
      kind: 'attackPhase',
      step: null,
      seat: 0,
    });
    expect(on(s, { type: 'setAttackPhase', seat: 0, step: null })).toBeNull();
  });

  it('the timed end of a highlight pulse is not logged', () => {
    const lit = play([{ type: 'addHighlight', seat: 0, cardId: uid, kind: 'effect' }], onBoard);
    expect(on(lit, { type: 'clearHighlight', seat: 0, cardId: uid, kind: 'effect' })).toBeNull();
  });
});

describe('logEntryText (report transcript, ADR-084)', () => {
  const card = (name: string, hidden = false) => ({
    uid: 'u',
    cardId: 'X',
    name,
    owner: 0 as const,
    hidden,
  });

  it('the log view wording with card names; hidden cards marked for admins', () => {
    expect(logEntryText({ kind: 'draw', count: 2, seat: 0 })).toBe('Draw 2 Cards');
    expect(
      logEntryText({
        kind: 'move',
        seat: 0,
        card: card('Guilmon', true),
        extra: 0,
        from: { zone: 'hand' },
        to: { zone: 'deck', end: 'bottom' },
      }),
    ).toBe('Guilmon (hidden) Hand ➟ Deck Bottom');
    expect(
      logEntryText({
        kind: 'suspend',
        seat: 1,
        card: card('Growlmon'),
        at: { zone: 'battleArea' },
        suspended: true,
      }),
    ).toBe('Growlmon at Battle Area ➟ Suspend');
    expect(
      logEntryText({
        kind: 'modify',
        seat: 0,
        card: card('Guilmon'),
        at: { zone: 'battleArea' },
        plusDp: 1000,
        plusSecurityAttacks: 0,
        keywords: ['SICK', 'Rush'],
        colors: ['Red'],
      }),
    ).toBe('Guilmon at Battle Area ➟ Set Modifiers: DP +1000, Sick 💫, Rush, Colors Red');
    expect(
      logEntryText({
        kind: 'indicator',
        seat: 0,
        indicator: 'attack',
        source: card('Guilmon'),
        target: { zone: 'security', owner: 1 },
      }),
    ).toBe('⚔️ Guilmon ➟ Seat 2 Security');
    expect(logEntryText({ kind: 'phase', phase: 'DRAW', turnPassed: false, seat: 0 })).toBe(
      'Phase ➟ Draw',
    );
    expect(logEntryText({ kind: 'phase', phase: 'UNSUSPEND', turnPassed: true, seat: 0 })).toBe(
      'Pass Turn',
    );
    expect(
      logEntryText({
        kind: 'phase',
        phase: 'UNSUSPEND',
        turnPassed: true,
        memory: { from: 0, to: -3 },
        seat: 0,
      }),
    ).toBe('Pass Turn (Memory 0 ➟ -3)');
    // the reader on the other side sees the gauge mirrored
    expect(
      plainText(
        {
          kind: 'phase',
          phase: 'UNSUSPEND',
          turnPassed: true,
          memory: { from: 1, to: -3 },
          seat: 0,
        },
        false,
      ),
    ).toBe('Pass Turn (Memory -1 ➟ 3)');
    expect(logEntryText({ kind: 'attackPhase', step: 'COUNTER_BLOCK', seat: 0 })).toBe(
      'Attack Phase ➟ COUNTER＋BLOCK',
    );
    expect(logEntryText({ kind: 'memory', from: 2, to: -1, seat: 1 })).toBe('Memory 2 ➟ -1');
  });
});
