import { describe, expect, it } from 'vitest';
import {
  HIDDEN_CARD_ID,
  HIDDEN_EGG_ID,
  applySpectatorPatch,
  createInitialState,
  describeAction,
  emptySpectatorPatch,
  isHiddenCardId,
  redactForSpectator,
  redactLogEntry,
  redactSpectatorAction,
  spectateAccess,
  spectatorAliasRotation,
  spectatorPatch,
  visibleGames,
  type Action,
  type GameState,
  type LogEntry,
  type SpectateListEntry,
} from '../src/index';
import { board, card, ctx, ok, stack, up, withSeat } from './reducer/helpers';

/*
 * Spectator redaction (human 2026-11-09, ADR-081): no hidden card identity in what a spectator
 * receives, layout (counts, positions, faces, ids) intact.
 */

/** Every card id anywhere in a JSON value (state, action, log line). */
function cardIds(value: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [key, inner] of Object.entries(v)) {
        if (key === 'cardId' && typeof inner === 'string') out.push(inner);
        else walk(inner);
      }
    }
  };
  walk(value);
  return out;
}

/** A board with a secret in every hidden place and a known card in every visible one. */
function fullBoard(): GameState {
  const s = board({
    hand: [card('h1', 'D2'), up('h2', 'D3'), card('h3', 'EGG')],
    deck: [card('d1', 'D2'), up('d2', 'D3')],
    eggDeck: [card('e1', 'EGG')],
    security: [card('s1', 'D2'), up('s2', 'D1')],
    trash: [up('t1', 'D1'), card('t2', 'D3')],
    reveal: [up('r1', 'D1'), card('r2', 'D2')],
    breedingArea: stack('b', [card('b1', 'EGG'), up('b2', 'D1')]),
    battleArea: [
      stack('x', [card('x1', 'D3'), up('x2', 'D1')], {
        linked: [card('l1', 'APP'), up('l2', 'APP2')],
      }),
      stack('y', [card('y1', 'D2')]),
    ],
  });
  return withSeat(1, { hand: [card('o1', 'D3', { owner: 1 })] }, s);
}

const SECRET = ['D2', 'D3', 'EGG', 'APP'];

describe('redactForSpectator', () => {
  const redacted = redactForSpectator(fullBoard(), ctx);
  const p = redacted.players[0];

  it('hides face-down hand, security, trash, stack and linked cards; the decks always', () => {
    expect(p.hand.map((c) => c.cardId)).toEqual([HIDDEN_CARD_ID, 'D3', HIDDEN_EGG_ID]);
    expect(p.deck.map((c) => c.cardId)).toEqual([HIDDEN_CARD_ID, HIDDEN_CARD_ID]);
    expect(p.eggDeck.map((c) => c.cardId)).toEqual([HIDDEN_EGG_ID]);
    expect(p.security.map((c) => c.cardId)).toEqual([HIDDEN_CARD_ID, 'D1']);
    expect(p.trash.map((c) => c.cardId)).toEqual(['D1', HIDDEN_CARD_ID]);
    expect(p.breedingArea!.cards.map((c) => c.cardId)).toEqual([HIDDEN_EGG_ID, 'D1']);
    expect(p.battleArea[0]!.cards.map((c) => c.cardId)).toEqual([HIDDEN_CARD_ID, 'D1']);
    expect(p.battleArea[0]!.linked.map((c) => c.cardId)).toEqual([HIDDEN_CARD_ID, 'APP2']);
    expect(p.battleArea[1]!.cards.map((c) => c.cardId)).toEqual([HIDDEN_CARD_ID]);
    expect(redacted.players[1].hand.map((c) => c.cardId)).toEqual([HIDDEN_CARD_ID]);
  });

  it('never hides the reveal area (the opponent view shows it face up)', () => {
    expect(p.reveal.map((c) => c.cardId)).toEqual(['D1', 'D2']);
  });

  it('keeps uids, faces, owners, counts and stack shape; placeholders get default modifiers', () => {
    const original = fullBoard().players[0];
    expect(p.hand.map((c) => c.uid)).toEqual(original.hand.map((c) => c.uid));
    expect(p.deck.map((c) => c.faceUp)).toEqual([false, true]);
    expect(p.battleArea.map((s) => [s.id, s.cards.length, s.linked.length])).toEqual([
      ['x', 2, 2],
      ['y', 1, 0],
    ]);
    // the printed colours of a hidden card would name it
    expect(p.hand[0]!.modifiers).toEqual({
      plusDp: 0,
      plusSecurityAttacks: 0,
      keywords: [],
      colors: [],
    });
    expect(redacted.players[1].hand[0]!.owner).toBe(1);
  });

  it('no secret card id remains anywhere', () => {
    const shownIds = new Set(['D1', 'D3', 'APP2']);
    const ids = cardIds(redacted);
    // the visible ones are D1, the shown hand D3 and the face-up linked APP2 / reveal D2
    expect(ids.filter((id) => !isHiddenCardId(id) && !shownIds.has(id))).toEqual(['D2']);
    expect(p.reveal[1]!.cardId).toBe('D2');
    for (const secret of SECRET) {
      const leaked = [...p.deck, ...p.eggDeck, ...p.security, ...p.hand].filter(
        (c) => !c.faceUp && c.cardId === secret,
      );
      expect(leaked).toEqual([]);
    }
  });

  it('a card moved face up to the battle area becomes visible; face down it stays hidden', () => {
    const s = board({ hand: [card('h1', 'D2'), card('h2', 'D3')] });
    const played = ok(s, {
      type: 'moveCard',
      seat: 0,
      uid: 'h1',
      to: { kind: 'newStack' },
      faceUp: true,
    });
    const hidden = ok(played, {
      type: 'moveCard',
      seat: 0,
      uid: 'h2',
      to: { kind: 'newStack' },
      faceUp: false,
    });
    const r = redactForSpectator(hidden, ctx);
    expect(r.players[0].battleArea.map((x) => x.cards[0]!.cardId)).toEqual(['D2', HIDDEN_CARD_ID]);
  });

  it('aliases every uid: cards, indicators and highlights', () => {
    const s: GameState = {
      ...fullBoard(),
      indicators: [{ id: 'i', fromCardId: 'x2', toCardId: 'h1', kind: 'attack' }],
      highlights: [{ cardId: 'h1', kind: 'target' }],
    };
    const alias = (uid: string) => `a-${uid}`;
    const r = redactForSpectator(s, ctx, alias);
    expect(r.players[0].hand.map((c) => c.uid)).toEqual(['a-h1', 'a-h2', 'a-h3']);
    expect(r.players[0].battleArea[0]!.cards[1]!.uid).toBe('a-x2');
    expect(r.indicators[0]).toMatchObject({ fromCardId: 'a-x2', toCardId: 'a-h1' });
    expect(r.highlights[0]!.cardId).toBe('a-h1');
  });

  it('leaves the initial state as it is', () => {
    expect(redactForSpectator(createInitialState(), ctx)).toEqual(createInitialState());
  });
});

describe('spectatorAliasRotation', () => {
  it('a shuffle renews every card of the shuffled zone; a mulligan hand and deck', () => {
    const s = board({ deck: [card('d1'), card('d2')], security: [card('s1')], hand: [card('h1')] });
    const shuffled = ok(s, { type: 'shuffle', seat: 0, zone: 'deck', order: [1, 0] });
    expect(
      spectatorAliasRotation({ type: 'shuffle', seat: 0, zone: 'deck', order: [1, 0] }, shuffled),
    ).toEqual(['d2', 'd1']);
    expect(
      spectatorAliasRotation({ type: 'shuffle', seat: 0, zone: 'security', order: [0] }, s),
    ).toEqual(['s1']);
    expect(
      spectatorAliasRotation({ type: 'mulligan', seat: 0, order: [0, 1, 2] }, s).sort(),
    ).toEqual(['d1', 'd2', 'h1']);
    expect(spectatorAliasRotation({ type: 'draw', seat: 0 }, s)).toEqual([]);
  });
});

describe('redactSpectatorAction', () => {
  const alias = (uid: string) => `a-${uid}`;
  const cases: [Action, Partial<Action>][] = [
    [
      {
        type: 'setup',
        seat: 0,
        deck: ['D2', 'D3'],
        egg: ['EGG'],
        uids: ['u1', 'u2', 'u3'],
        deckOrder: [1, 0],
        eggOrder: [0],
      },
      { deck: [], egg: [], uids: [], deckOrder: [], eggOrder: [] },
    ],
    [{ type: 'shuffle', seat: 0, zone: 'deck', order: [2, 0, 1] }, { order: [] }],
    [{ type: 'mulligan', seat: 1, order: [1, 0] }, { order: [] }],
    [
      { type: 'moveCard', seat: 0, uid: 'h1', to: { kind: 'newStack' }, faceUp: true },
      { uid: 'a-h1', to: { kind: 'newStack' }, faceUp: true },
    ],
    [
      { type: 'moveCards', seat: 0, uids: ['h1', 'h2'], to: { kind: 'newStack' } },
      { uids: ['a-h1', 'a-h2'] },
    ],
    [{ type: 'flipCards', seat: 0, uids: ['h1'] }, { uids: ['a-h1'] }],
    [{ type: 'flip', seat: 0, uid: 'h1' }, { uid: 'a-h1' }],
    [
      {
        type: 'setModifiers',
        seat: 0,
        uid: 'h1',
        modifiers: { plusDp: 1000, plusSecurityAttacks: 0, keywords: [], colors: ['Blue'] },
      },
      { uid: 'a-h1', modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors: [] } },
    ],
    [
      { type: 'addIndicator', seat: 0, id: 'i', fromCardId: 'x', toCardId: 'y', kind: 'attack' },
      { fromCardId: 'a-x', toCardId: 'a-y', id: 'i' },
    ],
    [{ type: 'addHighlight', seat: 0, cardId: 'h1', kind: 'effect' }, { cardId: 'a-h1' }],
    [{ type: 'clearHighlight', seat: 0, cardId: 'h1' }, { cardId: 'a-h1' }],
    [
      { type: 'createToken', seat: 0, tokenId: 'T', uid: 't1' },
      { uid: 'a-t1', tokenId: 'T' },
    ],
    [{ type: 'setMemory', seat: 0, value: 3 }, { value: 3 }],
  ];
  it.each(cases)('%o', (action, expected) => {
    const r = redactSpectatorAction(action, alias);
    expect(r).toMatchObject({ type: action.type, seat: action.seat, ...expected });
  });

  it('a redacted setup names no card', () => {
    const r = redactSpectatorAction({
      type: 'setup',
      seat: 0,
      deck: ['D2'],
      egg: ['EGG'],
      uids: ['u1', 'u2'],
      deckOrder: [0],
      eggOrder: [0],
    });
    expect(JSON.stringify(r)).not.toMatch(/D2|EGG|u1/);
  });
});

describe('redactLogEntry', () => {
  it('a hidden card loses id and name; a shown one keeps them; uids aliased', () => {
    const s = board({ deck: [card('d1', 'D2')], hand: [card('h1', 'D3')] });
    const draw = ok(s, {
      type: 'moveCard',
      seat: 0,
      uid: 'd1',
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
    const hiddenEntry = describeAction(
      s,
      { type: 'moveCard', seat: 0, uid: 'd1', to: { kind: 'pile', zone: 'hand', position: 'top' } },
      draw,
      ctx,
    )!;
    expect(hiddenEntry).toMatchObject({ card: { cardId: 'D2', hidden: true } });
    const r = redactLogEntry(hiddenEntry, (u) => `a-${u}`);
    expect(r).toMatchObject({
      card: { uid: 'a-d1', cardId: HIDDEN_CARD_ID, name: '', hidden: true },
    });
    expect(JSON.stringify(r)).not.toContain('D2');

    const play = {
      type: 'moveCard',
      seat: 0,
      uid: 'h1',
      to: { kind: 'newStack' },
      faceUp: true,
    } as const;
    const shownEntry = describeAction(draw, play, ok(draw, play), ctx)!;
    expect(redactLogEntry(shownEntry)).toMatchObject({ card: { cardId: 'D3', hidden: false } });
  });

  it('reaches cards in lists (choose mode)', () => {
    const entry: LogEntry = {
      kind: 'moveMany',
      seat: 0,
      to: { zone: 'deck' },
      cards: [
        {
          card: { uid: 'a', cardId: 'D2', name: 'D2', owner: 0, hidden: true },
          from: { zone: 'hand' },
        },
        {
          card: { uid: 'b', cardId: 'D1', name: 'D1', owner: 0, hidden: false },
          from: { zone: 'trash' },
        },
      ],
    };
    expect(cardIds(redactLogEntry(entry))).toEqual([HIDDEN_CARD_ID, 'D1']);
  });
});

describe('spectatorPatch / applySpectatorPatch', () => {
  const a = redactForSpectator(fullBoard(), ctx);

  it('carries only the changed zones and gauges; applying it rebuilds the next state', () => {
    const nextFull = ok(fullBoard(), { type: 'draw', seat: 0 });
    const b = redactForSpectator({ ...nextFull, memory: 2 }, ctx);
    const patch = spectatorPatch(a, b);
    expect(Object.keys(patch.players[0]).sort()).toEqual(['deck', 'hand']);
    expect(patch.players[1]).toEqual({});
    expect(patch.rest).toEqual({ memory: 2 });
    const applied = applySpectatorPatch(a, patch);
    expect(applied).toEqual(b);
    // untouched zones and the untouched seat keep their references
    expect(applied.players[0].trash).toBe(a.players[0].trash);
    expect(applied.players[1]).toBe(a.players[1]);
  });

  it('survives the wire (JSON) incl. a removed breeding stack and a null result', () => {
    const b: GameState = {
      ...a,
      players: [{ ...a.players[0], breedingArea: null }, a.players[1]],
      result: null,
      attackPhase: { seat: 0, step: 'WHEN_ATTACKING' },
    };
    const wire = JSON.parse(JSON.stringify(spectatorPatch(a, b)));
    expect(applySpectatorPatch(a, wire)).toEqual(b);
  });

  it('an empty patch keeps the state object', () => {
    const patch = spectatorPatch(a, redactForSpectator(fullBoard(), ctx));
    expect(emptySpectatorPatch(patch)).toBe(true);
    expect(applySpectatorPatch(a, patch)).toBe(a);
  });
});

describe('Spectate list (visibleGames / spectateAccess)', () => {
  const player = (userId: string) => ({
    userId,
    displayName: userId,
    avatarId: 'agumon',
    discordAvatarUrl: null,
  });
  const entry = (gameId: string, patch: Partial<SpectateListEntry> = {}): SpectateListEntry => ({
    listing: {
      gameId,
      title: null,
      format: 'standard',
      players: [player('u-amy'), player('u-bob')],
      spectators: 0,
      hasPassword: false,
    },
    listed: true,
    spectatorsAllowed: true,
    admittedIds: [],
    createdAt: 1,
    ...patch,
  });
  const viewer = { userId: 'u-cat', blockedIds: [] as string[], friendIds: [] as string[] };

  it('lists listed games with spectators, newest first; never private, no-spectator or own games', () => {
    const games = visibleGames(
      [
        entry('old', { createdAt: 1 }),
        entry('new', { createdAt: 5 }),
        entry('private', { listed: false }),
        entry('closed', { spectatorsAllowed: false }),
      ],
      viewer,
    );
    expect(games.map((g) => g.gameId)).toEqual(['new', 'old']);
    expect(visibleGames([entry('g')], { ...viewer, userId: 'u-amy' })).toEqual([]);
  });

  it('hides games with a block in either direction with a player', () => {
    expect(visibleGames([entry('g')], { ...viewer, blockedIds: ['u-bob'] })).toEqual([]);
  });

  it('a password room asks everyone but friends of a player and earlier members', () => {
    const locked = entry('g', {
      listing: { ...entry('g').listing, hasPassword: true },
      admittedIds: ['u-dan'],
    });
    expect(visibleGames([locked], viewer)[0]!.hasPassword).toBe(true);
    expect(visibleGames([locked], { ...viewer, friendIds: ['u-amy'] })[0]!.hasPassword).toBe(false);
    expect(visibleGames([locked], { ...viewer, userId: 'u-dan' })[0]!.hasPassword).toBe(false);
    expect(
      spectateAccess(
        {
          listed: true,
          spectatorsAllowed: true,
          admittedIds: [],
          playerIds: ['u-amy', 'u-bob'],
          hasPassword: true,
        },
        { ...viewer, friendIds: ['u-bob'] },
      ),
    ).toEqual({ allowed: true, passwordNeeded: false });
  });
});
