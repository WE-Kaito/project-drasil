import { VERIFY_IMAGE_PER_WINDOW, type NsfwPrediction } from '@drasil/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * POST /api/custom-cards/verify-image (ADR-090) without a DB or network: session validation and
 * the report store are mocked, the download + classification go through the `imageCheck` seam,
 * the Discord webhook through a mocked global `fetch`.
 */

process.env.DISCORD_WEBHOOK_URL = 'https://discord.example/api/webhooks/1/abc';

const db = vi.hoisted(() => ({
  users: [] as { id: string; displayName: string; discordId: string; banned: boolean }[],
  reports: [] as Record<string, unknown>[],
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

const fetchMock = vi.fn(
  async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }),
);
vi.stubGlobal('fetch', fetchMock);

const { app } = await import('../src/http/app');
const { customCardsClock, resetCustomCardLimits } = await import('../src/http/customCards');
const { reportWebhook } = await import('../src/http/reports');
const { imageCheck, ImageCheckError } = await import('../src/customCards/imageCheck');
const { ImageFetchError } = await import('../src/customCards/imageFetch');

const preds = (p: Partial<Record<NsfwPrediction['className'], number>>): NsfwPrediction[] =>
  (['Drawing', 'Hentai', 'Neutral', 'Porn', 'Sexy'] as const).map((className) => ({
    className,
    probability: p[className] ?? 0,
  }));

let verdict: () => Promise<NsfwPrediction[]> = async () => preds({ Neutral: 1 });
const classified: string[] = [];
// A real (tiny) PNG: the accepted path re-encodes it for the art embed (ADR-091).
const { default: sharp } = await import('sharp');
const ART_BYTES = await sharp({
  create: { width: 40, height: 30, channels: 3, background: '#3366aa' },
})
  .png()
  .toBuffer();
imageCheck.classifyUrl = async (url) => {
  classified.push(url);
  return { predictions: await verdict(), bytes: ART_BYTES };
};

let now = Date.UTC(2026, 10, 16, 12, 0, 0);
customCardsClock.now = () => now;

const URL_OK = 'https://images.example.com/art.png';

const verify = (body: unknown, token: string | null = 'tok-amy') =>
  app.request('/api/custom-cards/verify-image', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { Cookie: `drasil_session=${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  db.users = [
    { id: 'amy', displayName: 'Amy', discordId: '1001', banned: false },
    { id: 'ban', displayName: 'Banned', discordId: '1004', banned: true },
  ];
  db.reports = [];
  classified.length = 0;
  verdict = async () => preds({ Neutral: 1 });
  resetCustomCardLimits();
  fetchMock.mockClear();
  now += 24 * 60 * 60 * 1000;
});

describe('POST /api/custom-cards/verify-image', () => {
  it('401 without a session, 403 when banned', async () => {
    expect((await verify({ url: URL_OK }, null)).status).toBe(401);
    expect((await verify({ url: URL_OK }, 'tok-ban')).status).toBe(403);
    expect(classified).toEqual([]);
  });

  it('400 for a missing / non-https / credentialed / private URL, without a download', async () => {
    for (const body of [
      {},
      { url: 42 },
      { url: 'http://images.example.com/a.png' },
      { url: 'https://u:p@images.example.com/a.png' },
      { url: 'https://127.0.0.1/a.png' },
      { url: 'https://[::1]/a.png' },
      { url: 'https://10.1.2.3/a.png' },
      { url: 'https://images.example.com:8443/a.png' },
    ]) {
      const res = await verify(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(['invalid_url', 'blocked_host']).toContain(
        ((await res.json()) as { error: string }).error,
      );
    }
    expect(classified).toEqual([]);
  });

  it('accepted: 200 with the predictions (most likely first), no report', async () => {
    verdict = async () => preds({ Drawing: 0.2, Neutral: 0.7, Sexy: 0.1 });
    const res = await verify({ url: URL_OK });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      accepted: boolean;
      predictions: NsfwPrediction[];
      artDataUrl: string | null;
    };
    expect(body.accepted).toBe(true);
    expect(body.predictions[0]).toEqual({ className: 'Neutral', probability: 0.7 });
    // ADR-091: the checked image comes back re-encoded for the client's card render.
    expect(body.artDataUrl).toMatch(/^data:image\/webp;base64,/);
    const embedded = Buffer.from(body.artDataUrl!.split(',')[1]!, 'base64');
    expect((await sharp(embedded).metadata()).format).toBe('webp');
    expect(classified).toEqual([URL_OK]);
    expect(db.reports).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejected: 200 accepted false, a SYSTEM report "NSFW content" with the URL, webhook as SYSTEM', async () => {
    verdict = async () => preds({ Porn: 0.6, Hentai: 0.2, Sexy: 0.2 });
    const res = await verify({ url: URL_OK });
    expect(res.status).toBe(200);
    const rejected = (await res.json()) as { accepted: boolean; artDataUrl: string | null };
    expect(rejected.accepted).toBe(false);
    expect(rejected.artDataUrl).toBeNull();
    expect(db.reports).toEqual([
      {
        reporterId: null,
        reportedId: 'amy',
        reason: 'NSFW content',
        context: 'customCardArt',
        ref: URL_OK,
        createdAt: new Date(now),
      },
    ]);
    await reportWebhook.last;
    const body = JSON.parse(fetchMock.mock.calls.at(-1)![1]!.body as string) as {
      embeds: { title: string; fields: { name: string; value: string }[] }[];
    };
    const field = (name: string) => body.embeds[0]!.fields.find((f) => f.name === name)?.value;
    expect(body.embeds[0]!.title).toBe('New system report');
    expect(field('Reporter')).toBe('SYSTEM');
    expect(field('Reported')).toBe('Amy (1001)');
    expect(field('Reason')).toBe('NSFW content');
    expect(field('NSFW score')).toBe('80 % Porn + Hentai');
    expect(field('Image URL')).toContain('images.example.com/art.png');
  });

  it('the same rejected URL again within the cooldown files no second report', async () => {
    verdict = async () => preds({ Hentai: 0.9 });
    await verify({ url: URL_OK });
    await verify({ url: URL_OK });
    expect(db.reports).toHaveLength(1);
    await verify({ url: `${URL_OK}?v=2` });
    expect(db.reports).toHaveLength(2);
  });

  it('maps download / decode failures to their codes', async () => {
    const cases = [
      [new ImageFetchError('fetch_failed'), 422, 'fetch_failed'],
      [new ImageFetchError('not_image'), 422, 'not_image'],
      [new ImageFetchError('too_large'), 413, 'too_large'],
      [new ImageFetchError('blocked_host'), 400, 'blocked_host'],
      [new ImageCheckError('not_image'), 422, 'not_image'],
      [new ImageCheckError('busy'), 503, 'busy'],
      [new ImageCheckError('unavailable'), 503, 'unavailable'],
      [new Error('boom'), 503, 'unavailable'],
    ] as const;
    for (const [error, status, code] of cases) {
      resetCustomCardLimits();
      verdict = async () => {
        throw error;
      };
      const res = await verify({ url: URL_OK });
      expect(res.status, code).toBe(status);
      expect(await res.json()).toEqual({ error: code });
    }
    expect(db.reports).toEqual([]);
  });

  it(`rate limit: ${VERIFY_IMAGE_PER_WINDOW} checks per window, then 429 until it slides`, async () => {
    for (let i = 0; i < VERIFY_IMAGE_PER_WINDOW; i++) {
      expect((await verify({ url: URL_OK })).status).toBe(200);
    }
    const limited = await verify({ url: URL_OK });
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: 'rate_limited' });
    now += 10 * 60 * 1000;
    expect((await verify({ url: URL_OK })).status).toBe(200);
  });
});
