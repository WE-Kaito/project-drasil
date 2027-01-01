import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '@drasil/shared';
import type { CardDb, CardSyncState } from '../src/cards/cardDb';
import { getCards, getEtag, resetCardStore, setCards } from '../src/cards/cardStore';
import {
  isStale,
  predatesMapping,
  sourceHashOf,
  startCardSync,
  syncCards,
  syncIfStale,
  type SyncDeps,
} from '../src/cards/cardSync';
import { UPSTREAM_CARDS_URL } from '../src/cards/mapUpstreamCard';
import { isOfferedCard } from '../src/cards/offeredCards';
import * as upstreamFixture from './fixtures/upstreamCards';

const body = JSON.stringify([
  upstreamFixture.agumon,
  upstreamFixture.option,
  { id: 'BAD-1', name: {} },
  { ...upstreamFixture.agumon, id: 'BAD-2', cardLv: 'broken' },
]);

function fakeDb(state: CardSyncState | null = null) {
  return {
    loadCards: vi.fn(async (): Promise<Card[]> => []),
    getSyncState: vi.fn(async () => state),
    saveCards: vi.fn(async () => {}),
    touchFetchedAt: vi.fn(async () => {}),
  } satisfies CardDb;
}

const log = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() });
const now = new Date('2026-10-18T12:00:00Z');
/** The main list answers `text`; every extra list (ADR-093) answers `extra`, an empty list by default. */
const okFetch = (text = body, extra: string | number = '[]') =>
  vi.fn(async (url: string) =>
    url === UPSTREAM_CARDS_URL
      ? new Response(text, { status: 200 })
      : typeof extra === 'number'
        ? new Response('x', { status: extra })
        : new Response(extra, { status: 200 }),
  ) as unknown as typeof fetch;

function deps(over: Partial<SyncDeps> = {}): SyncDeps {
  return { fetch: okFetch(), now: () => now, db: fakeDb(), log: log(), ...over };
}

beforeEach(() => resetCardStore());

describe('syncCards', () => {
  it('maps, skips malformed entries, upserts once and swaps the store', async () => {
    const d = deps();
    expect(await syncCards(d)).toBe('updated');
    const db = d.db as ReturnType<typeof fakeDb>;
    expect(db.saveCards).toHaveBeenCalledTimes(1);
    const [saved, state] = db.saveCards.mock.calls[0] as unknown as [Card[], CardSyncState];
    expect(saved.map((c) => c.uniqueCardNumber)).toEqual(['BT1-010', 'ST1-16']);
    expect(state).toMatchObject({ fetchedAt: now, count: 2 });
    expect(state.sourceHash).toMatch(/^m4:[0-9a-f]{64}$/);
    expect(getCards()?.map((c) => c.uniqueCardNumber)).toEqual(['BT1-010', 'ST1-16']);
    expect(d.log.warn).toHaveBeenCalledWith(
      'cards: skipped malformed card',
      'BAD-2',
      expect.stringContaining('cardLv'),
    );
  });

  it('duplicate upstream ids: first occurrence wins, upserted once', async () => {
    const twice = JSON.stringify([
      upstreamFixture.agumon,
      { ...upstreamFixture.agumon, name: { english: 'Agumon (dup)' } },
    ]);
    const d = deps({ fetch: okFetch(twice) });
    expect(await syncCards(d)).toBe('updated');
    const [saved] = (d.db as ReturnType<typeof fakeDb>).saveCards.mock.calls[0] as unknown as [
      Card[],
    ];
    expect(saved.map((c) => c.name)).toEqual(['Agumon']);
    expect(getCards()?.map((c) => c.name)).toEqual(['Agumon']);
    expect(d.log.info).toHaveBeenCalledWith('cards: 1 duplicate upstream ids ignored (first wins)');
  });

  it('error log is compact: truncated message plus driver cause, no params', async () => {
    const db = fakeDb();
    const huge = `Failed query: insert ... params: ${'x'.repeat(5000)}`;
    db.saveCards.mockRejectedValueOnce(
      new Error(huge, {
        cause: Object.assign(
          new Error('ON CONFLICT DO UPDATE command cannot affect row a second time'),
          {
            code: '21000',
          },
        ),
      }),
    );
    const d = deps({ db });
    expect(await syncCards(d)).toBe('failed');
    const line = (d.log.error as ReturnType<typeof vi.fn>).mock.calls[0]![1] as string;
    expect(line.length).toBeLessThan(600);
    expect(line).toContain('cause.code=21000');
    expect(line).toContain('cannot affect row a second time');
  });

  it('merges over the previous set; nothing is dropped', async () => {
    setCards([{ ...(await mapped()), uniqueCardNumber: 'OLD-1' }]);
    await syncCards(deps());
    expect(getCards()?.map((c) => c.uniqueCardNumber)).toEqual(['BT1-010', 'OLD-1', 'ST1-16']);
  });

  it('same hash → no upsert, only fetched_at, store unchanged', async () => {
    const sourceHash = sourceHashOf(body, '[]');
    const db = fakeDb({ fetchedAt: new Date(0), sourceHash, count: 2 });
    expect(await syncCards(deps({ db }))).toBe('unchanged');
    expect(db.saveCards).not.toHaveBeenCalled();
    expect(db.touchFetchedAt).toHaveBeenCalledWith(now);
    expect(getCards()).toBeNull();
  });

  it('timeout → aborts, logs, DB and store unchanged', async () => {
    const hanging = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    ) as unknown as typeof fetch;
    const d = deps({ fetch: hanging, timeoutMs: 10 });
    expect(await syncCards(d)).toBe('failed');
    expect(d.log.error).toHaveBeenCalledWith('cards: sync failed', 'aborted');
    expect((d.db as ReturnType<typeof fakeDb>).saveCards).not.toHaveBeenCalled();
    expect(getCards()).toBeNull();
  });

  it('HTTP error, invalid JSON or a DB failure → failed, store unchanged', async () => {
    const status = vi.fn(async () => new Response('x', { status: 502 })) as unknown as typeof fetch;
    expect(await syncCards(deps({ fetch: status }))).toBe('failed');
    expect(await syncCards(deps({ fetch: okFetch('{nope') }))).toBe('failed');
    expect(await syncCards(deps({ fetch: okFetch('[]') }))).toBe('failed');
    const db = fakeDb();
    db.saveCards.mockRejectedValueOnce(new Error('db down'));
    expect(await syncCards(deps({ db }))).toBe('failed');
    expect(getCards()).toBeNull();
  });
});

describe('extra upstream lists (Alysion cards, human 2026-12-24, ADR-093)', () => {
  const alysion = JSON.stringify([
    { ...upstreamFixture.agumon, id: 'BD01-02', name: { english: 'Gemmon' } },
    { ...upstreamFixture.agumon, name: { english: 'Agumon (extra)' } },
    // Alysion cards no starter deck holds are not served (human 2026-12-31)
    { ...upstreamFixture.agumon, id: 'BD01-01', name: { english: 'Not offered' } },
    { ...upstreamFixture.agumon, id: 'BD01-02_P1', name: { english: 'Alt art, not offered' } },
    { ...upstreamFixture.agumon, id: 'SD01-01', name: { english: 'Not offered' } },
    { ...upstreamFixture.agumon, id: 'ED02-03', name: { english: 'Not offered' } },
  ]);

  it('merges the extra list after the main list; the main list wins a shared id', async () => {
    const d = deps({ fetch: okFetch(body, alysion) });
    expect(await syncCards(d)).toBe('updated');
    const [saved, state] = (d.db as ReturnType<typeof fakeDb>).saveCards.mock
      .calls[0] as unknown as [Card[], CardSyncState];
    expect(saved.map((c) => [c.uniqueCardNumber, c.name])).toEqual([
      ['BT1-010', 'Agumon'],
      ['ST1-16', expect.any(String)],
      ['BD01-02', 'Gemmon'],
    ]);
    expect(state).toMatchObject({ count: 3, sourceHash: sourceHashOf(body, alysion) });
    expect(state.sourceHash).not.toBe(sourceHashOf(body));
  });

  it("of the Alysion cards only the starter decks' ones are served; other numbers always", () => {
    const offered = (id: string) => isOfferedCard({ uniqueCardNumber: id });
    // ST-25 / ST-26 hold these (main deck, alt art cover)
    for (const id of ['BD01-02', 'BD02-08', 'SD01-04', 'ED01-01', 'ED01-09', 'ED01-10_P2'])
      expect(offered(id)).toBe(true);
    for (const id of ['BD01-01', 'BD01-02_P1', 'BD05-10', 'SD02-01', 'ED02-01', 'ED01-09_P1'])
      expect(offered(id)).toBe(false);
    for (const id of ['BT1-010', 'ST25-02', 'EX12-032', 'P-035', 'LM-027', 'AD1-005', 'CUSTOM-1'])
      expect(offered(id)).toBe(true);
  });

  it('boot: Alysion rows stored before the rule are left out of the served set', async () => {
    const card = await mapped();
    const db = fakeDb({ fetchedAt: now, sourceHash: sourceHashOf('x'), count: 3 });
    db.loadCards.mockResolvedValue([
      card,
      { ...card, uniqueCardNumber: 'BD01-02' },
      { ...card, uniqueCardNumber: 'BD01-01' },
    ]);
    const onCardsChanged = vi.fn(async () => {});
    startCardSync(deps({ db, onCardsChanged }));
    await vi.waitFor(() => expect(onCardsChanged).toHaveBeenCalledTimes(1));
    expect(
      getCards()
        ?.map((c) => c.uniqueCardNumber)
        .sort(),
    ).toEqual(['BD01-02', 'BT1-010']);
  });

  it('an extra list that fails or is no array is skipped: the main list still syncs', async () => {
    for (const extra of [404, '{nope', '{"cards":[]}']) {
      resetCardStore();
      const d = deps({ fetch: okFetch(body, extra) });
      expect(await syncCards(d)).toBe('updated');
      const [saved, state] = (d.db as ReturnType<typeof fakeDb>).saveCards.mock
        .calls[0] as unknown as [Card[], CardSyncState];
      expect(saved.map((c) => c.uniqueCardNumber)).toEqual(['BT1-010', 'ST1-16']);
      expect(state.sourceHash).toBe(sourceHashOf(body));
      expect(d.log.warn).toHaveBeenCalledWith(
        'cards: extra list skipped',
        expect.stringContaining('PreparedAlysionCardsENG.json'),
        expect.any(String),
      );
    }
  });

  it('only the extra list answering is still a failed sync', async () => {
    const onlyExtra = vi.fn(async (url: string) =>
      url === UPSTREAM_CARDS_URL
        ? new Response('x', { status: 502 })
        : new Response(alysion, { status: 200 }),
    ) as unknown as typeof fetch;
    const d = deps({ fetch: onlyExtra });
    expect(await syncCards(d)).toBe('failed');
    expect((d.db as ReturnType<typeof fakeDb>).saveCards).not.toHaveBeenCalled();
  });
});

describe('mapping version (rarity, 2026-11-09)', () => {
  it('the stored hash covers the mapping version, not only the body', async () => {
    const { createHash } = await import('node:crypto');
    expect(sourceHashOf(body)).toBe(`m4:${createHash('sha256').update(body).digest('hex')}`);
    // a body stored under the old (plain) hash is re-mapped, not skipped
    const plain = createHash('sha256').update(body).digest('hex');
    const db = fakeDb({ fetchedAt: new Date(0), sourceHash: plain, count: 2 });
    expect(await syncCards(deps({ db }))).toBe('updated');
    expect(getCards()?.every((c) => c.rarity === 'C')).toBe(true);
  });

  it('predatesMapping: the stored hash lacks the current mapping prefix', () => {
    expect(predatesMapping({ sourceHash: sourceHashOf(body) })).toBe(false);
    expect(predatesMapping({ sourceHash: 'a'.repeat(64) })).toBe(true);
    expect(predatesMapping({ sourceHash: `m2:${'a'.repeat(64)}` })).toBe(true);
    expect(predatesMapping({ sourceHash: `m3:${'a'.repeat(64)}` })).toBe(true);
    expect(predatesMapping(null)).toBe(true);
  });

  it('boot with old stored cards: loads them (rarity null), re-syncs at once, runs the hook', async () => {
    const card = await mapped();
    const { rarity: _rarity, ...old } = card;
    const db = fakeDb({ fetchedAt: now, sourceHash: 'old', count: 1 });
    db.loadCards.mockResolvedValue([{ ...old, uniqueCardNumber: 'OLD-1' } as Card]);
    const onCardsChanged = vi.fn(async () => {});
    const d = deps({ db, onCardsChanged });
    startCardSync(d);
    await vi.waitFor(() => expect(onCardsChanged).toHaveBeenCalled());
    expect(d.fetch).toHaveBeenCalledTimes(2); // fresh fetchedAt, synced anyway (main + extra list)
    expect(db.saveCards).toHaveBeenCalledTimes(1);
    expect(getCards()?.find((c) => c.uniqueCardNumber === 'OLD-1')?.rarity).toBeNull();
  });

  it('boot with current cards and a fresh sync: no fetch, the hook runs once', async () => {
    const db = fakeDb({ fetchedAt: now, sourceHash: sourceHashOf('x'), count: 1 });
    // a card upstream dropped keeps no rarity key; that alone triggers no re-sync
    const { rarity: _rarity, ...orphan } = await mapped();
    db.loadCards.mockResolvedValue([
      await mapped(),
      { ...orphan, uniqueCardNumber: 'GONE-1' } as Card,
    ]);
    const onCardsChanged = vi.fn(async () => {});
    const d = deps({ db, onCardsChanged });
    startCardSync(d);
    await vi.waitFor(() => expect(onCardsChanged).toHaveBeenCalledTimes(1));
    expect(d.fetch).not.toHaveBeenCalled();
    expect(getCards()?.find((c) => c.uniqueCardNumber === 'GONE-1')?.rarity).toBeNull();
  });
});

describe('24 h rule', () => {
  it('stale when never fetched or ≥ 24 h old', () => {
    expect(isStale(undefined, now)).toBe(true);
    expect(isStale(new Date(now.getTime() - 24 * 3.6e6), now)).toBe(true);
    expect(isStale(new Date(now.getTime() - 23 * 3.6e6), now)).toBe(false);
  });

  it('syncIfStale fetches only when stale', async () => {
    const fresh = deps({ db: fakeDb({ fetchedAt: now, sourceHash: 'h', count: 1 }) });
    await syncIfStale(fresh);
    expect(fresh.fetch).not.toHaveBeenCalled();
    const stale = deps();
    await syncIfStale(stale);
    expect(stale.fetch).toHaveBeenCalledTimes(2); // main + extra list
  });
});

describe('cardStore', () => {
  it('ETag depends only on content, not on input order', async () => {
    const a = await mapped();
    const b = { ...a, uniqueCardNumber: 'A-1' };
    setCards([a, b]);
    const first = getEtag();
    setCards([b, a]);
    expect(getEtag()).toBe(first);
  });
});

async function mapped(): Promise<Card> {
  const { mapUpstreamCard } = await import('../src/cards/mapUpstreamCard');
  return mapUpstreamCard(upstreamFixture.agumon)!;
}
