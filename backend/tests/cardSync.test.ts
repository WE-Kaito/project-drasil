import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '@drasil/shared';
import type { CardDb, CardSyncState } from '../src/cards/cardDb';
import { getCards, getEtag, resetCardStore, setCards } from '../src/cards/cardStore';
import { isStale, syncCards, syncIfStale, type SyncDeps } from '../src/cards/cardSync';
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
const okFetch = (text = body) =>
  vi.fn(async () => new Response(text, { status: 200 })) as unknown as typeof fetch;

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
    expect(state.sourceHash).toMatch(/^[0-9a-f]{64}$/);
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
    const { createHash } = await import('node:crypto');
    const sourceHash = createHash('sha256').update(body).digest('hex');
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
    expect(stale.fetch).toHaveBeenCalledTimes(1);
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
