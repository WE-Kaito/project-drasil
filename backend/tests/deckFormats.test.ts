import { FALLBACK_CARD, type Card } from '@drasil/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/db/client', () => ({ db: {} }));

const { refreshDeckFormats, rowFormats } = await import('../src/db/deckFormats');
const { resetCardStore, setCards } = await import('../src/cards/cardStore');

const card = (id: string, rarity: Card['rarity']): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  rarity,
});

type Row = {
  id: string;
  main: string[];
  egg: string[];
  allowedFormats: string[] | null;
  traits?: string[] | null;
};

/** Fake drizzle over `rows`: select → all rows; update → the row of the `id` param. */
function fakeDb(rows: Row[]) {
  const updates: { id: string; allowedFormats: string[] }[] = [];
  const params = (node: unknown, out: unknown[] = []): unknown[] => {
    if (!node || typeof node !== 'object') return out;
    const n = node as { queryChunks?: unknown[]; value?: unknown; constructor: { name: string } };
    if (n.constructor.name === 'Param') out.push(n.value);
    n.queryChunks?.forEach((chunk) => params(chunk, out));
    return out;
  };
  const db = {
    select: () => ({ from: async () => rows.map((r) => ({ ...r })) }),
    update: () => ({
      set: (values: { allowedFormats: string[]; traits: string[] }) => ({
        where: (where: unknown) => ({
          returning: async () => {
            const [id, main] = params(where) as [string, string[]];
            const row = rows.find((r) => r.id === id);
            // the lists changed meanwhile: no write
            if (!row || JSON.stringify(row.main) !== JSON.stringify(main)) return [];
            row.allowedFormats = values.allowedFormats;
            row.traits = values.traits;
            updates.push({ id, allowedFormats: values.allowedFormats });
            return [{ id }];
          },
        }),
      }),
    }),
  };
  return { db: db as never, updates };
}

const commons = Array<string>(50).fill('C-1');

beforeEach(() => {
  resetCardStore();
  setCards([card('C-1', 'C'), card('R-1', 'R'), card('E-1', 'U')]);
});

describe('refreshDeckFormats (ADR-080 backfill / refresh)', () => {
  it('computes NULL rows (backfill) and changed values, skips equal ones', async () => {
    const rows: Row[] = [
      { id: 'a', main: commons, egg: ['E-1'], allowedFormats: null },
      {
        id: 'b',
        main: commons,
        egg: [],
        allowedFormats: ['standard', 'unlimited', 'pauper'],
        traits: ['UNKNOWN'],
      },
      { id: 'c', main: [...commons.slice(1), 'R-1'], egg: [], allowedFormats: ['pauper'] },
      { id: 'd', main: ['C-1'], egg: [], allowedFormats: null },
    ];
    const { db, updates } = fakeDb(rows);
    expect(await refreshDeckFormats(db)).toBe(3);
    expect(updates.map((u) => u.id)).toEqual(['a', 'c', 'd']);
    expect(rows.map((r) => r.allowedFormats)).toEqual([
      ['standard', 'unlimited', 'pauper'],
      ['standard', 'unlimited', 'pauper'],
      ['standard', 'unlimited'],
      [],
    ]);
    // a second run writes nothing
    expect(await refreshDeckFormats(db)).toBe(0);
  });

  it('backfills the traits (ADR-082) of a row whose formats are already right', async () => {
    setCards([{ ...card('C-1', 'C'), digiType: ['Dragon', 'Vaccine'] }, card('E-1', 'U')]);
    const rows: Row[] = [
      {
        id: 'a',
        main: commons,
        egg: ['E-1'],
        allowedFormats: ['standard', 'unlimited', 'pauper'],
        traits: null,
      },
    ];
    const { db, updates } = fakeDb(rows);
    expect(await refreshDeckFormats(db)).toBe(1);
    expect(updates.map((u) => u.id)).toEqual(['a']);
    expect(rows[0]!.traits).toEqual(['DRAGON', 'UNKNOWN', 'VACCINE']);
    expect(await refreshDeckFormats(db)).toBe(0);
  });

  it('a deck with custom cards loses the formats stored before ADR-096', async () => {
    const main = [...commons.slice(1), 'CUSTOM-001'];
    const rows: Row[] = [
      { id: 'a', main, egg: [], allowedFormats: ['standard', 'unlimited'], traits: null },
    ];
    // until the refresh reaches the row, its stored value is not served either
    expect(rowFormats(rows[0]!)).toEqual([]);
    expect(rowFormats({ main, egg: [], allowedFormats: null })).toEqual([]);
    const { db } = fakeDb(rows);
    expect(await refreshDeckFormats(db)).toBe(1);
    expect(rows[0]!.allowedFormats).toEqual([]);
    expect(await refreshDeckFormats(db)).toBe(0);
  });

  it('a no-op before the first card load', async () => {
    resetCardStore();
    const { db, updates } = fakeDb([{ id: 'a', main: commons, egg: [], allowedFormats: null }]);
    expect(await refreshDeckFormats(db)).toBe(0);
    expect(updates).toHaveLength(0);
  });

  it('a deck saved meanwhile (other lists) is not overwritten', async () => {
    const rows: Row[] = [{ id: 'a', main: commons, egg: [], allowedFormats: null }];
    const { db } = fakeDb(rows);
    const select = db as unknown as { select: () => { from: () => Promise<Row[]> } };
    const original = select.select;
    select.select = () => ({
      from: async () => {
        const snapshot = await original().from();
        rows[0] = { id: 'a', main: ['C-1'], egg: [], allowedFormats: [] }; // the save
        return snapshot;
      },
    });
    expect(await refreshDeckFormats(db)).toBe(0);
    expect(rows[0]!.allowedFormats).toEqual([]);
  });
});

describe('rowFormats', () => {
  it('the stored value (cleaned), else computed, else none', () => {
    expect(rowFormats({ main: [], egg: [], allowedFormats: ['pauper', 'x', 'standard'] })).toEqual([
      'standard',
      'pauper',
    ]);
    expect(rowFormats({ main: commons, egg: [], allowedFormats: null })).toEqual([
      'standard',
      'unlimited',
      'pauper',
    ]);
    resetCardStore();
    expect(rowFormats({ main: commons, egg: [], allowedFormats: null })).toEqual([]);
  });
});
