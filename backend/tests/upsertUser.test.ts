import { describe, expect, it, vi } from 'vitest';
import { upsertUser, type UserLoginStore } from '../src/auth/upsertUser';

// No DB: `upsertUser` takes its store as a parameter; this fake keeps users in memory and
// enforces the case-insensitive unique name index like Postgres (ADR-075).
const uniqueViolation = () =>
  Object.assign(new Error('Failed query'), {
    cause: Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: 'users_display_name_lower_idx',
    }),
  });

function fakeStore(names: string[] = []) {
  const rows = names.map((displayName, i) => ({
    id: `old-${i}`,
    discordId: `d-old-${i}`,
    displayName,
  }));
  const store: UserLoginStore & { rows: typeof rows; beforeInsert?: () => void } = {
    rows,
    refresh: vi.fn(
      async (discordId: string) => rows.find((r) => r.discordId === discordId)?.id ?? null,
    ),
    namesLike: vi.fn(async (base: string) =>
      rows.map((r) => r.displayName).filter((n) => new RegExp(`^${base}\\d*$`, 'i').test(n)),
    ),
    insert: vi.fn(async (values) => {
      store.beforeInsert?.();
      const same = rows.find((r) => r.discordId === values.discordId);
      if (same) return same.id;
      if (rows.some((r) => r.displayName.toLowerCase() === values.displayName.toLowerCase()))
        throw uniqueViolation();
      rows.push({ id: values.id, discordId: values.discordId, displayName: values.displayName });
      return values.id;
    }),
  };
  return store;
}

const profile = (id: string, global_name: string | null, username = 'user') => ({
  id,
  username,
  global_name,
  avatar: null,
});
const now = new Date('2026-11-08T12:00:00Z');
let ids = 0;
const newId = () => `new-${++ids}`;

describe('upsertUser (first login, unique display names)', () => {
  it('a free Discord name is kept', async () => {
    const store = fakeStore(['Agumon']);
    const id = await upsertUser(profile('d1', 'Kaito'), now, store, newId);
    expect(store.rows.find((r) => r.id === id)?.displayName).toBe('Kaito');
  });

  it('falls back to the username without a global name', async () => {
    const store = fakeStore();
    const id = await upsertUser(profile('d1', null, 'kaito_dev'), now, store, newId);
    expect(store.rows.find((r) => r.id === id)?.displayName).toBe('kaito_dev');
  });

  it('a taken name gets the lowest free number, case-insensitively', async () => {
    const store = fakeStore(['kaito']);
    const a = await upsertUser(profile('d1', 'Kaito'), now, store, newId);
    expect(store.rows.find((r) => r.id === a)?.displayName).toBe('Kaito1');
    const b = await upsertUser(profile('d2', 'KAITO'), now, store, newId);
    expect(store.rows.find((r) => r.id === b)?.displayName).toBe('KAITO2');
  });

  it('fills a gap: Kaito and Kaito2 taken → Kaito1', async () => {
    const store = fakeStore(['Kaito', 'Kaito2']);
    const id = await upsertUser(profile('d1', 'Kaito'), now, store, newId);
    expect(store.rows.find((r) => r.id === id)?.displayName).toBe('Kaito1');
  });

  it('a known user only gets the Discord fields refreshed, the name stays', async () => {
    const store = fakeStore(['Kaito']);
    const id = await upsertUser(profile('d-old-0', 'Someone Else'), now, store, newId);
    expect(id).toBe('old-0');
    expect(store.refresh).toHaveBeenCalledWith('d-old-0', {
      username: 'user',
      discordAvatar: null,
      lastLoginAt: now,
    });
    expect(store.insert).not.toHaveBeenCalled();
    expect(store.rows[0]!.displayName).toBe('Kaito');
  });

  it('race: another login takes the computed name first → retries with the next free one', async () => {
    const store = fakeStore(['Kaito']);
    let raced = false;
    store.beforeInsert = () => {
      if (raced) return;
      raced = true;
      // A concurrent first login of another user grabbed "Kaito1" between lookup and insert.
      store.rows.push({ id: 'racer', discordId: 'd-racer', displayName: 'Kaito1' });
    };
    const id = await upsertUser(profile('d1', 'Kaito'), now, store, newId);
    expect(store.rows.find((r) => r.id === id)?.displayName).toBe('Kaito2');
    expect(store.insert).toHaveBeenCalledTimes(2);
  });

  it('gives up after repeated name conflicts and rethrows; other errors are not retried', async () => {
    const store = fakeStore();
    store.insert = vi.fn(async () => {
      throw uniqueViolation();
    });
    await expect(upsertUser(profile('d1', 'Kaito'), now, store, newId)).rejects.toThrow(
      'Failed query',
    );
    expect(store.insert).toHaveBeenCalledTimes(5);

    const broken = fakeStore();
    broken.insert = vi.fn(async () => {
      throw new Error('connection lost');
    });
    await expect(upsertUser(profile('d1', 'Kaito'), now, broken, newId)).rejects.toThrow(
      'connection lost',
    );
    expect(broken.insert).toHaveBeenCalledTimes(1);
  });
});
