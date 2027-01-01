import {
  MAX_CUSTOM_CARDS,
  type Card,
  type CustomCardArt,
  type NsfwPrediction,
} from '@drasil/shared';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Saved custom cards (ADR-091) without a DB or network: session validation, the report store and
 * the custom card store are in-memory fakes with the routes' semantics; the art download and the
 * classification go through the `imageCheck` seam; the uploaded image is a real WebP / PNG (sharp
 * runs for real: format, size and re-encode checks).
 */

process.env.ADMIN_DISCORD_IDS = '9001';

interface FakeUser {
  id: string;
  displayName: string;
  discordId: string;
  banned: boolean;
}

interface FakeRow {
  id: number;
  ownerId: string;
  card: Card;
  art: CustomCardArt;
  artUrl: string | null;
  image: Buffer;
  imageMime: string;
  approved: boolean;
  approvedBy: string | null;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const db = vi.hoisted(() => ({
  users: [] as FakeUser[],
  reports: [] as Record<string, unknown>[],
  rows: [] as FakeRow[],
  serial: 0,
}));

vi.mock('../src/auth/session', () => ({
  validateSessionToken: vi.fn(async (token: string) => {
    const id = token.startsWith('tok-') ? token.slice(4) : null;
    const user = db.users.find((u) => u.id === id);
    return user
      ? {
          session: { id: `s-${id}`, expiresAt: new Date(Date.now() + 3.6e6) },
          user: { ...user, banReason: null },
        }
      : null;
  }),
}));

vi.mock('../src/reports/reportStore', () => ({
  findUser: vi.fn(async (id: string) => db.users.find((u) => u.id === id) ?? null),
  insertReport: vi.fn(async (r: Record<string, unknown>) => {
    db.reports.push(r);
  }),
  activeReportStats: vi.fn(async () => ({ total: 1, distinctReporters: 1 })),
  countActiveReports: vi.fn(async () => 0),
}));

vi.mock('../src/db/deckFormats', () => ({ refreshDeckFormats: vi.fn(async () => 0) }));

vi.mock('../src/customCards/customCardStore', () => {
  const meta = ({ image: _i, imageMime: _m, approvedBy: _b, ...rest }: FakeRow) => ({ ...rest });
  const own = (ownerId: string, id: number) =>
    db.rows.find((r) => r.id === id && r.ownerId === ownerId);
  return {
    countOwned: vi.fn(
      async (ownerId: string) => db.rows.filter((r) => r.ownerId === ownerId).length,
    ),
    createCustomCard: vi.fn(async (ownerId: string, write: Partial<FakeRow>, now: Date) => {
      if (db.rows.filter((r) => r.ownerId === ownerId).length >= 10) return null;
      const row = {
        id: ++db.serial,
        ownerId,
        ...write,
        approved: false,
        approvedBy: null,
        approvedAt: null,
        createdAt: now,
        updatedAt: now,
      } as FakeRow;
      db.rows.push(row);
      return meta(row);
    }),
    updateOwnCustomCard: vi.fn(
      async (ownerId: string, id: number, write: Partial<FakeRow>, now: Date) => {
        const row = own(ownerId, id);
        if (!row) return null;
        Object.assign(row, write, {
          approved: false,
          approvedBy: null,
          approvedAt: null,
          updatedAt: now,
        });
        return meta(row);
      },
    ),
    deleteOwnCustomCard: vi.fn(async (ownerId: string, id: number) => {
      const row = own(ownerId, id);
      if (!row) return false;
      db.rows.splice(db.rows.indexOf(row), 1);
      return true;
    }),
    listOwnCustomCards: vi.fn(async (ownerId: string) =>
      db.rows
        .filter((r) => r.ownerId === ownerId)
        .reverse()
        .map(meta),
    ),
    listApprovedCustomCards: vi.fn(async () => db.rows.filter((r) => r.approved).map(meta)),
    findCustomCardImage: vi.fn(async (id: number) => db.rows.find((r) => r.id === id) ?? null),
    listAdminCustomCards: vi.fn(async (filter: string, offset: number, limit: number) =>
      [...db.rows]
        .filter((r) => filter === 'all' || r.approved === (filter === 'approved'))
        .sort((a, b) => Number(a.approved) - Number(b.approved) || a.id - b.id)
        .slice(offset, offset + limit)
        .map((r) => ({
          ...meta(r),
          ownerName: db.users.find((u) => u.id === r.ownerId)!.displayName,
          ownerDiscordId: db.users.find((u) => u.id === r.ownerId)!.discordId,
          approvedByName: db.users.find((u) => u.id === r.approvedBy)?.displayName ?? null,
        })),
    ),
    setCustomCardApproved: vi.fn(
      async (id: number, approved: boolean, adminId: string, now: Date) => {
        const row = db.rows.find((r) => r.id === id);
        if (!row) return null;
        Object.assign(
          row,
          approved
            ? { approved, approvedBy: adminId, approvedAt: now }
            : { approved, approvedBy: null, approvedAt: null },
        );
        return meta(row);
      },
    ),
    deleteCustomCard: vi.fn(async (id: number) => {
      const at = db.rows.findIndex((r) => r.id === id);
      if (at < 0) return false;
      db.rows.splice(at, 1);
      return true;
    }),
  };
});

vi.stubGlobal(
  'fetch',
  vi.fn(async () => new Response(null, { status: 204 })),
);

const { app } = await import('../src/http/app');
const { customCardsClock, resetCustomCardLimits } = await import('../src/http/customCards');
const { imageCheck } = await import('../src/customCards/imageCheck');
const { getApprovedCustomCards, resetApprovedCustomCards } =
  await import('../src/customCards/approvedCards');

const preds = (p: Partial<Record<NsfwPrediction['className'], number>>): NsfwPrediction[] =>
  (['Drawing', 'Hentai', 'Neutral', 'Porn', 'Sexy'] as const).map((className) => ({
    className,
    probability: p[className] ?? 0,
  }));

const ART = 'https://images.example.com/art.png';
let urlVerdict = preds({ Neutral: 1 });
let imageVerdict = preds({ Drawing: 1 });
const classifiedUrls: string[] = [];
let classifiedImages = 0;
const ART_BYTES = await sharp({
  create: { width: 40, height: 30, channels: 3, background: '#3366aa' },
})
  .png()
  .toBuffer();
imageCheck.classifyUrl = async (url) => {
  classifiedUrls.push(url);
  return { predictions: urlVerdict, bytes: ART_BYTES };
};
imageCheck.classifyBytes = async () => {
  classifiedImages++;
  return imageVerdict;
};

let now = Date.UTC(2026, 10, 16, 12, 0, 0);
customCardsClock.now = () => now;

const WEBP = (
  await sharp({ create: { width: 630, height: 880, channels: 3, background: '#224488' } })
    .webp({ quality: 60 })
    .toBuffer()
).toString('base64');
const PNG = (
  await sharp({ create: { width: 630, height: 880, channels: 4, background: '#aa2244' } })
    .png()
    .toBuffer()
).toString('base64');
const SQUARE = (
  await sharp({ create: { width: 600, height: 600, channels: 3, background: '#000' } })
    .webp()
    .toBuffer()
).toString('base64');
const JPEG = (
  await sharp({ create: { width: 630, height: 880, channels: 3, background: '#000' } })
    .jpeg()
    .toBuffer()
).toString('base64');

const draft = (over: Partial<Card> = {}): Card =>
  ({
    uniqueCardNumber: 'CUSTOM-XXX',
    name: 'Greymon',
    imgUrl: ART,
    cardType: 'Digimon',
    color: ['Red'],
    attribute: 'Vaccine',
    cardNumber: 'CUSTOM-XXX',
    digivolveConditions: [{ color: 'Red', cost: 2, level: '3' }],
    specialDigivolve: null,
    stage: 'Champion',
    digiType: ['Dinosaur'],
    dp: 4000,
    playCost: 5,
    level: 4,
    mainEffect: 'Delete 1.',
    inheritedEffect: null,
    aceEffect: null,
    burstDigivolve: null,
    digiXros: null,
    dnaDigivolve: null,
    securityEffect: null,
    rule: null,
    linkDP: null,
    linkEffect: null,
    linkRequirement: null,
    assembly: null,
    dualEffect: null,
    optionCardColorRequirement: null,
    optionCardEffect: null,
    restrictions: null,
    illustrator: 'Artist',
    rarity: 'R',
    ...over,
  }) as Card;

const body = (over: Record<string, unknown> = {}) => ({
  card: draft(),
  art: { x: 0, y: 0, scale: 100 },
  artUrl: ART,
  image: WEBP,
  ...over,
});

const call = (method: string, path: string, who: string | null, json?: unknown) =>
  app.request(`/api${path}`, {
    method,
    headers: {
      ...(json === undefined ? {} : { 'content-type': 'application/json' }),
      ...(who ? { Cookie: `drasil_session=tok-${who}` } : {}),
    },
    ...(json === undefined ? {} : { body: JSON.stringify(json) }),
  });

const save = (who: string, json: unknown = body()) => call('POST', '/custom-cards', who, json);
const verify = (who: string, url = ART) => call('POST', '/custom-cards/verify-image', who, { url });

beforeEach(() => {
  db.users = [
    { id: 'amy', displayName: 'Amy', discordId: '1001', banned: false },
    { id: 'bob', displayName: 'Bob', discordId: '1002', banned: false },
    { id: 'ban', displayName: 'Banned', discordId: '1004', banned: true },
    { id: 'adm', displayName: 'Admin', discordId: '9001', banned: false },
  ];
  db.reports = [];
  db.rows = [];
  db.serial = 0;
  urlVerdict = preds({ Neutral: 1 });
  imageVerdict = preds({ Drawing: 1 });
  classifiedUrls.length = 0;
  classifiedImages = 0;
  resetCustomCardLimits();
  resetApprovedCustomCards();
  now += 24 * 60 * 60 * 1000;
});

describe('POST /api/custom-cards (create)', () => {
  it('401 without a session, 403 when banned', async () => {
    expect((await call('POST', '/custom-cards', null, body())).status).toBe(401);
    expect((await save('ban')).status).toBe(403);
    expect(db.rows).toEqual([]);
  });

  it('saves an unapproved card numbered CUSTOM-001; owner, number and image are the server’s', async () => {
    const res = await save('amy', body({ card: draft({ uniqueCardNumber: 'BT1-001' }) }));
    expect(res.status).toBe(201);
    const dto = (await res.json()) as { number: string; approved: boolean; card: Card };
    expect(dto.number).toBe('CUSTOM-001');
    expect(dto.approved).toBe(false);
    expect(dto.card.uniqueCardNumber).toBe('CUSTOM-001');
    expect(dto.card.cardNumber).toBe('CUSTOM-001');
    expect(dto.card.illustrator).toBe('Artist');
    expect(dto.card.imgUrl).toBe(`/api/custom-cards/image/CUSTOM-001?v=${now}`);
    expect(db.rows[0]!.ownerId).toBe('amy');
    expect(db.rows[0]!.imageMime).toBe('image/webp');
    expect((await sharp(db.rows[0]!.image).metadata()).format).toBe('webp');
    expect((await save('amy')).status).toBe(201);
    expect(db.rows[1]!.id).toBe(2);
  });

  it('a PNG upload (no WebP encoder) is re-encoded as WebP', async () => {
    expect((await save('amy', body({ image: PNG }))).status).toBe(201);
    expect((await sharp(db.rows[0]!.image).metadata()).format).toBe('webp');
  });

  it('400 for an invalid card / art / URL / image', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ card: draft({ name: '' }) }, 'invalid_card'],
      [{ card: draft({ mainEffect: 'x'.repeat(1001) }) }, 'invalid_card'],
      [{ art: { x: 99, y: 0, scale: 100 } }, 'invalid_card'],
      [{ art: { x: 0, y: 0, scale: 100, rotation: 181 } }, 'invalid_card'],
      [{ art: { x: 0, y: 0, scale: 100, rotation: 12.5 } }, 'invalid_card'],
      [{ art: { x: 0, y: 0, scale: 100, cropX: 41 } }, 'invalid_card'],
      [{ art: { x: 0, y: 0, scale: 100, cropY: '5' } }, 'invalid_card'],
      [{ artUrl: 'http://images.example.com/a.png' }, 'invalid_url'],
      [{ artUrl: 'https://127.0.0.1/a.png' }, 'blocked_host'],
      [{ image: '' }, 'invalid_image'],
      [{ image: 'not base64 !!' }, 'invalid_image'],
      [{ image: SQUARE }, 'invalid_image'],
      [{ image: JPEG }, 'invalid_image'],
      [{ image: Buffer.from('hello').toString('base64') }, 'invalid_image'],
    ];
    for (const [over, error] of cases) {
      const res = await save('amy', body(over));
      expect(res.status, error).toBe(400);
      expect(await res.json()).toEqual({ error });
    }
    expect(db.rows).toEqual([]);
  });

  it(`at most ${MAX_CUSTOM_CARDS} cards per user: 409 card_limit`, async () => {
    for (let i = 0; i < MAX_CUSTOM_CARDS; i++) expect((await save('amy')).status).toBe(201);
    const res = await save('amy');
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'card_limit' });
    expect((await save('bob')).status).toBe(201);
  });

  it('an art URL the user verified is not downloaded again; an unverified one is checked', async () => {
    await save('amy');
    expect(classifiedUrls).toEqual([ART]);
    await save('amy');
    expect(classifiedUrls).toEqual([ART]); // checked within ART_VERIFIED_MS
    const other = 'https://images.example.com/other.png';
    expect((await verify('amy', other)).status).toBe(200);
    expect((await save('amy', body({ artUrl: other }))).status).toBe(201);
    expect(classifiedUrls).toEqual([ART, other]);
    expect((await save('amy', body({ artUrl: null }))).status).toBe(201);
    expect(classifiedImages).toBe(4); // the rendered image is classified on every save
  });

  it('NSFW art URL (not verified before): 422 nsfw + SYSTEM report, nothing saved', async () => {
    urlVerdict = preds({ Porn: 0.9 });
    const res = await save('amy');
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'nsfw' });
    expect(db.rows).toEqual([]);
    expect(db.reports).toMatchObject([
      { reporterId: null, reportedId: 'amy', reason: 'NSFW content', ref: ART },
    ]);
  });

  it('NSFW composite image: 422 nsfw + SYSTEM report, nothing saved', async () => {
    imageVerdict = preds({ Hentai: 0.8, Drawing: 0.2 });
    const res = await save('amy', body({ artUrl: null }));
    expect(res.status).toBe(422);
    expect(db.rows).toEqual([]);
    expect(db.reports).toMatchObject([
      { reporterId: null, reportedId: 'amy', context: 'customCardArt' },
    ]);
  });
});

describe('own cards', () => {
  it('a card saved before 2027-01-01 (numeric condition level) comes back with the level as text', async () => {
    await save('amy', body());
    const stored = db.rows[0]!.card as unknown as { digivolveConditions: { level: unknown }[] };
    expect(stored.digivolveConditions[0]!.level).toBe('3');
    stored.digivolveConditions[0]!.level = 3;
    const list = (await (await call('GET', '/custom-cards/mine', 'amy')).json()) as {
      cards: { card: { digivolveConditions: unknown[] } }[];
    };
    expect(list.cards[0]!.card.digivolveConditions).toEqual([
      { color: 'Red', cost: 2, level: '3' },
    ]);
  });

  it('the art view, its rotation included, comes back from create, update and the list', async () => {
    const mine = async () =>
      ((await (await call('GET', '/custom-cards/mine', 'amy')).json()) as { cards: unknown[] })
        .cards[0];
    // (the crop offsets of the small art picture travel with it)
    const turned = { x: 5, y: -5, scale: 120, rotation: -35, cropX: 12.5, cropY: -40 };
    expect(await (await save('amy', body({ art: turned }))).json()).toMatchObject({ art: turned });
    expect(await mine()).toMatchObject({ art: turned });
    // a client from before the slider sends its left quarter turn as 270
    const again = { ...turned, rotation: -90 };
    const legacy = body({ art: { ...turned, rotation: 270 } });
    const res = await call('PUT', '/custom-cards/CUSTOM-001', 'amy', legacy);
    expect(await res.json()).toMatchObject({ art: again });
    expect(await mine()).toMatchObject({ art: again });
    // turned back, or sent by a client without the field: stored as before
    for (const extra of [{ rotation: 0, cropX: 0, cropY: 0 }, {}]) {
      await call(
        'PUT',
        '/custom-cards/CUSTOM-001',
        'amy',
        body({ art: { x: 0, y: 0, scale: 100, ...extra } }),
      );
      expect(db.rows[0]!.art).toStrictEqual({ x: 0, y: 0, scale: 100 });
    }
  });

  it('list with status and quota; update resets approval; owner-only update / delete', async () => {
    await save('amy');
    await save('amy');
    db.rows[0]!.approved = true;
    const list = await (await call('GET', '/custom-cards/mine', 'amy')).json();
    expect(list).toMatchObject({ count: 2, max: MAX_CUSTOM_CARDS });
    expect((list as { cards: { number: string; approved: boolean }[] }).cards).toEqual([
      expect.objectContaining({ number: 'CUSTOM-002', approved: false }),
      expect.objectContaining({ number: 'CUSTOM-001', approved: true }),
    ]);
    expect(await (await call('GET', '/custom-cards/mine', 'bob')).json()).toMatchObject({
      cards: [],
      count: 0,
    });

    // Bob may not touch Amy's card.
    const foreign = await call('PUT', '/custom-cards/CUSTOM-001', 'bob', body());
    expect(foreign.status).toBe(404);
    expect((await call('DELETE', '/custom-cards/CUSTOM-001', 'bob')).status).toBe(404);

    now += 1000;
    const updated = await call(
      'PUT',
      '/custom-cards/CUSTOM-001',
      'amy',
      body({ card: draft({ name: 'MetalGreymon' }) }),
    );
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({
      number: 'CUSTOM-001',
      approved: false,
      card: { name: 'MetalGreymon', imgUrl: `/api/custom-cards/image/CUSTOM-001?v=${now}` },
    });
    expect(db.rows[0]!.approved).toBe(false);

    expect((await call('DELETE', '/custom-cards/CUSTOM-001', 'amy')).status).toBe(204);
    expect((await call('DELETE', '/custom-cards/CUSTOM-001', 'amy')).status).toBe(404);
    expect((await call('PUT', '/custom-cards/BT1-001', 'amy', body())).status).toBe(404);
  });
});

describe('approved list and images', () => {
  it('GET /approved lists approved cards only, for every signed-in user', async () => {
    await save('amy');
    await save('amy');
    expect((await call('GET', '/custom-cards/approved', null)).status).toBe(401);
    expect(await (await call('GET', '/custom-cards/approved', 'bob')).json()).toEqual([]);
    expect(
      (await call('PUT', '/admin/custom-cards/CUSTOM-002/approval', 'adm', { approved: true }))
        .status,
    ).toBe(200);
    const approved = (await (await call('GET', '/custom-cards/approved', 'bob')).json()) as Card[];
    expect(approved.map((c) => c.uniqueCardNumber)).toEqual(['CUSTOM-002']);
    expect(approved[0]!.imgUrl).toMatch(/^\/api\/custom-cards\/image\/CUSTOM-002\?v=\d+$/);
    // The backend card index (deck statistics, game rooms) holds it too.
    expect(getApprovedCustomCards().map((c) => c.uniqueCardNumber)).toEqual(['CUSTOM-002']);
  });

  it('image: approved → anyone signed in, public + immutable when versioned; pending → owner / admin', async () => {
    await save('amy');
    const v = db.rows[0]!.updatedAt.getTime();
    const path = `/custom-cards/image/CUSTOM-001?v=${v}`;
    expect((await call('GET', path, 'bob')).status).toBe(404);
    expect((await call('GET', path, null)).status).toBe(401);
    const own = await call('GET', path, 'amy');
    expect(own.status).toBe(200);
    expect(own.headers.get('content-type')).toBe('image/webp');
    expect(own.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect((await call('GET', path, 'adm')).status).toBe(200);

    db.rows[0]!.approved = true;
    const res = await call('GET', path, 'bob');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(Buffer.from(await res.arrayBuffer()).equals(db.rows[0]!.image)).toBe(true);
    const unversioned = await call('GET', '/custom-cards/image/CUSTOM-001', 'bob');
    expect(unversioned.headers.get('cache-control')).toBe('public, max-age=300');
    expect((await call('GET', '/custom-cards/image/CUSTOM-9', 'bob')).status).toBe(404);
  });
});

describe('admin', () => {
  it('admins only; pending first; approve / revoke / delete', async () => {
    await save('amy');
    await save('bob');
    expect((await call('GET', '/admin/custom-cards', 'amy')).status).toBe(403);

    await call('PUT', '/admin/custom-cards/CUSTOM-001/approval', 'adm', { approved: true });
    const page = (await (await call('GET', '/admin/custom-cards', 'adm')).json()) as {
      cards: { number: string; approved: boolean; owner: { displayName: string } }[];
    };
    expect(page.cards.map((c) => [c.number, c.approved, c.owner.displayName])).toEqual([
      ['CUSTOM-002', false, 'Bob'],
      ['CUSTOM-001', true, 'Amy'],
    ]);
    const pending = (await (
      await call('GET', '/admin/custom-cards?status=pending', 'adm')
    ).json()) as { cards: unknown[] };
    expect(pending.cards).toHaveLength(1);
    expect((await call('GET', '/admin/custom-cards?status=bogus', 'adm')).status).toBe(400);
    expect(
      (await call('PUT', '/admin/custom-cards/CUSTOM-001/approval', 'adm', { approved: 'y' }))
        .status,
    ).toBe(400);

    // Revoke: no longer in the approved list.
    await call('PUT', '/admin/custom-cards/CUSTOM-001/approval', 'adm', { approved: false });
    expect(await (await call('GET', '/custom-cards/approved', 'bob')).json()).toEqual([]);
    // An owner edit of an approved card resets the approval (and leaves the approved set).
    await call('PUT', '/admin/custom-cards/CUSTOM-002/approval', 'adm', { approved: true });
    expect(getApprovedCustomCards()).toHaveLength(1);
    await call('PUT', '/custom-cards/CUSTOM-002', 'bob', body());
    expect(getApprovedCustomCards()).toHaveLength(0);

    expect((await call('DELETE', '/admin/custom-cards/CUSTOM-002', 'amy')).status).toBe(403);
    expect((await call('DELETE', '/admin/custom-cards/CUSTOM-002', 'adm')).status).toBe(204);
    expect((await call('DELETE', '/admin/custom-cards/CUSTOM-002', 'adm')).status).toBe(404);
    expect(db.rows.map((r) => r.id)).toEqual([1]);
  });
});
