import { expect, test, type Page, type Route } from '@playwright/test';
import {
  CHAT_ME,
  RPS_DECIDED,
  installColyseusMock,
  installGlobalChatMock,
  seatInfo,
  startedGame,
} from './colyseusMock';
import { installFriendsApi, installPresenceMock, pushPresenceEvent } from './friendsMock';
import { FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';

/*
 * Reports, the reported-user warning, the admin area and the live ban (ADR-083) without a
 * backend: `/api/admin/*` and `/api/reports` are stateful `page.route` fakes.
 */

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 10, 11, 12, 0, 0);

interface FakeAdminUser {
  id: string;
  displayName: string;
  discordId: string;
  avatarId: string;
  discordAvatarUrl: string | null;
  banned: boolean;
  isAdmin: boolean;
}

const user = (
  id: string,
  displayName: string,
  discordId: string,
  banned = false,
): FakeAdminUser => ({
  id,
  displayName,
  discordId,
  avatarId: 'agumon',
  discordAvatarUrl: null,
  banned,
  isAdmin: false,
});

interface Reported extends FakeAdminUser {
  activeReports: number;
  distinctReporters: number;
  latestReportAt: number;
}

/** Installs the admin REST fake; returns its state and the recorded writes. */
async function installAdminApi(
  page: Page,
  options: {
    users: FakeAdminUser[];
    reported?: Reported[];
    delayPage2Ms?: number;
    /** `GET /reports/:id/details` body (default: two user reasons, two reporters). */
    details?: unknown;
  },
) {
  const state = { users: options.users, reported: options.reported ?? [] };
  const writes: { method: string; path: string }[] = [];
  const pageOf = <T>(list: T[], cursor: string | null) => {
    const offset = cursor ? Number(cursor) : 0;
    const users = list.slice(offset, offset + 15);
    return { users, nextCursor: offset + 15 < list.length ? String(offset + 15) : null };
  };
  const byName = (a: FakeAdminUser, b: FakeAdminUser) => a.displayName.localeCompare(b.displayName);
  await page.route(/\/api\/admin\/.*/, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/admin/, '');
    const cursor = url.searchParams.get('cursor');
    if (request.method() === 'GET' && path === '/users') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const found = state.users
        .filter((u) => u.displayName.toLowerCase().includes(q) || u.discordId === q)
        .sort(byName);
      return route.fulfill(json(pageOf(found, cursor)));
    }
    if (request.method() === 'GET' && path === '/bans') {
      return route.fulfill(json(pageOf(state.users.filter((u) => u.banned).sort(byName), cursor)));
    }
    if (request.method() === 'GET' && path === '/reports') {
      if (cursor && options.delayPage2Ms) {
        await new Promise((resolve) => setTimeout(resolve, options.delayPage2Ms));
      }
      // The server's order is the spec's input order (already sorted there).
      return route.fulfill(json(pageOf(state.reported, cursor)));
    }
    let m = /^\/reports\/([^/]+)\/details$/.exec(path);
    if (request.method() === 'GET' && m) {
      return route.fulfill(
        json(
          options.details ?? {
            reasons: [
              { reason: 'Cheating', count: 3 },
              { reason: 'Spam', count: 1 },
            ],
            reporters: [
              { id: 'r1', displayName: 'Ayla' },
              { id: 'r2', displayName: 'Brock' },
            ],
            systemReports: [],
          },
        ),
      );
    }
    m = /^\/users\/([^/]+)\/ban$/.exec(path);
    if (m) {
      writes.push({ method: request.method(), path });
      const target = state.users.find((u) => u.id === m![1]);
      if (!target) return route.fulfill(json({ error: 'not_found' }, 404));
      target.banned = request.method() === 'POST';
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill(json({ error: 'not_found' }, 404));
  });
  return { state, writes };
}

const ADMIN_ME = { isAdmin: true, discordId: '9001' };

const panel = (page: Page) => page.getByTestId('admin-panel');

async function openAdmin(page: Page) {
  await page.getByTestId('admin-button').first().click();
  await expect(panel(page)).toBeVisible();
}

test.describe('admin area', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the gavel shows only for admins (app header)', async ({ page }) => {
    await loggedIn(page);
    await page.goto('/');
    await expect(page.getByTestId('friends-button')).toBeVisible();
    await expect(page.getByTestId('admin-button')).toHaveCount(0);
  });

  test('admin: gavel in the header, not in the pinned page bar (/playground)', async ({ page }) => {
    await loggedIn(page, ADMIN_ME);
    await installAdminApi(page, { users: [] });
    await page.goto('/');
    const gavel = page.getByRole('banner').getByTestId('admin-button');
    await expect(gavel).toBeVisible();
    await expect(gavel).toHaveAccessibleName('Admin');
    // the game shell (/playground, /game) shows no gavel (human 2026-11-15)
    await page.goto('/playground');
    await expect(page.getByRole('navigation', { name: 'Page' })).toBeVisible();
    await expect(page.getByTestId('admin-button')).toHaveCount(0);
  });

  test('Bans: banned list, debounced search, ban / unban with a confirmation, no admin ban', async ({
    page,
  }) => {
    await loggedIn(page, ADMIN_ME);
    const root = { ...user('root', 'Root', '9001'), isAdmin: true };
    const api = await installAdminApi(page, {
      users: [
        root,
        user('amy', 'Amy', '1001'),
        user('bob', 'Bob', '1002', true),
        user('abe', 'Abe', '1003'),
      ],
    });
    await page.goto('/');
    await openAdmin(page);
    const bans = page.getByTestId('admin-bans-list');
    await expect(bans.getByTestId('admin-user-row')).toHaveCount(1);
    await expect(bans).toContainText('Bob');
    await expect(bans).toContainText('1002');

    await panel(page).getByRole('searchbox', { name: 'Search players' }).fill('a');
    const results = page.getByTestId('admin-search-list');
    await expect(results.getByTestId('admin-user-row')).toHaveCount(2);
    await expect(results.getByTestId('user-name')).toHaveText(['Abe', 'Amy']);
    await page.screenshot({ path: `${SHOTS}/admin-search.png` });

    // Ban Amy: asks first.
    await results.getByRole('button', { name: 'Ban Amy' }).click();
    const dialog = page.getByTestId('confirm-user-dialog');
    await expect(dialog).toContainText('Ban Amy?');
    await dialog.getByRole('button', { name: 'Yes' }).click();
    await expect.poll(() => api.writes).toEqual([{ method: 'POST', path: '/users/amy/ban' }]);
    await expect(results.getByRole('button', { name: 'Unban Amy' })).toBeVisible();
    await expect(panel(page)).toBeVisible();

    // Exact Discord id; an admin has no gavel.
    await panel(page).getByRole('searchbox', { name: 'Search players' }).fill('9001');
    await expect(results.getByTestId('user-name')).toHaveText(['Root']);
    await expect(results.getByTestId('admin-tag')).toHaveText('Admin');
    await expect(results.getByTestId('ban-button')).toHaveCount(0);

    // Back to the banned list: Amy and Bob; unban Bob.
    await panel(page).getByRole('searchbox', { name: 'Search players' }).fill('');
    await expect(bans.getByTestId('user-name')).toHaveText(['Amy', 'Bob']);
    await bans.getByRole('button', { name: 'Unban Bob' }).click();
    await expect(dialog).toContainText('Unban Bob?');
    await dialog.getByRole('button', { name: 'Yes' }).click();
    await expect(bans.getByTestId('user-name')).toHaveText(['Amy']);
    expect(api.writes.at(-1)).toEqual({ method: 'DELETE', path: '/users/bob/ban' });
  });

  test('Reports: server order, stats breakdowns, infinite scroll with skeletons', async ({
    page,
  }) => {
    await loggedIn(page, ADMIN_ME);
    const reported: Reported[] = Array.from({ length: 20 }, (_, i) => ({
      ...user(`r${i}`, `Reported ${String(i).padStart(2, '0')}`, `70${i}`),
      // Already in the server's order: distinct desc, then total desc.
      distinctReporters: 20 - i,
      activeReports: 40 - i,
      latestReportAt: T0 - i * DAY,
    }));
    await installAdminApi(page, { users: reported, reported, delayPage2Ms: 600 });
    await page.goto('/');
    await openAdmin(page);
    await panel(page).getByRole('tab', { name: 'Reports' }).click();
    const list = page.getByTestId('admin-reports-list');
    const rows = list.getByTestId('reported-row');
    await expect(rows).toHaveCount(15);
    await expect(rows.first().getByTestId('user-name')).toHaveText('Reported 00');
    await expect(rows.first().getByTestId('report-total')).toHaveText('40');
    await expect(rows.first().getByTestId('report-distinct')).toHaveText('20');
    // ~5.5 tiles visible: the list scrolls.
    const box = await list.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(270);

    // The total stat: per-reason counts; the distinct stat: the reporters.
    await rows.first().getByTestId('report-total').click();
    const reasons = rows.first().getByTestId('report-reasons');
    await expect(reasons).toContainText('Cheating');
    await expect(reasons).toContainText('3');
    await expect(reasons).toContainText('Spam');
    await rows.first().getByTestId('report-distinct').click();
    await expect(rows.first().getByTestId('report-reasons')).toHaveCount(0);
    await expect(rows.first().getByTestId('report-reporters')).toHaveText(/Ayla\s*Brock/);
    await page.screenshot({ path: `${SHOTS}/admin-reports.png` });

    // Scrolling to the end loads the next 5, with skeleton tiles meanwhile.
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(list.getByTestId('user-row-skeleton').first()).toBeVisible();
    await expect(rows).toHaveCount(20);
    await expect(list.getByTestId('user-row-skeleton')).toHaveCount(0);
    await expect(rows.last().getByTestId('user-name')).toHaveText('Reported 19');
  });
});

test.describe('admin area: SYSTEM reports (ADR-090)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a SYSTEM "NSFW content" report shows SYSTEM, the reason and the image URL', async ({
    page,
  }) => {
    await loggedIn(page, ADMIN_ME);
    const target: Reported = {
      ...user('r-nsfw', 'Uploader', '7100'),
      distinctReporters: 2,
      activeReports: 2,
      latestReportAt: T0,
    };
    const url = 'https://images.example.com/bad.png';
    await installAdminApi(page, {
      users: [target],
      reported: [target],
      details: {
        reasons: [{ reason: 'NSFW content', count: 2 }],
        reporters: [
          { id: null, displayName: 'SYSTEM' },
          { id: 'r1', displayName: 'Ayla' },
        ],
        systemReports: [
          { reason: 'NSFW content', context: 'customCardArt', ref: url, createdAt: T0 },
        ],
      },
    });
    await page.goto('/');
    await openAdmin(page);
    await panel(page).getByRole('tab', { name: 'Reports' }).click();
    const row = page.getByTestId('reported-row').first();
    await row.getByTestId('report-total').click();
    await expect(row.getByTestId('report-reasons')).toContainText('NSFW content');
    const system = row.getByTestId('system-report');
    await expect(system).toHaveCount(1);
    await expect(system).toContainText('NSFW content');
    const link = system.getByTestId('system-report-url');
    await expect(link).toHaveText(url);
    await expect(link).toHaveAttribute('href', url);
    await expect(link).toHaveAttribute('rel', /noreferrer/);
    await expect(row.locator('img')).toHaveCount(1); // the avatar only, never the reported image

    await row.getByTestId('report-distinct').click();
    const reporters = row.getByTestId('report-reporters');
    await expect(reporters.locator('li').first()).toHaveText('SYSTEM');
    await expect(reporters).toContainText('Ayla');
    await page.screenshot({ path: `${SHOTS}/admin-system-report.png` });
  });
});

test.describe('report dialog', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  /** Records `POST /api/reports` bodies; `status` per call (default 201). */
  async function installReportApi(page: Page, statuses: number[] = []) {
    const bodies: unknown[] = [];
    await page.route('**/api/reports', (route) => {
      bodies.push(route.request().postDataJSON());
      const status = statuses.shift() ?? 201;
      return route.fulfill(
        status === 201 ? { status, body: '' } : json({ error: 'rate_limited' }, status),
      );
    });
    return bodies;
  }

  const neo = { id: 'u-neo', displayName: 'Neo', avatarId: 'terriermon', discordAvatarUrl: null };

  test('from the global chat menu: reason required, right body; not on own messages; 429 text', async ({
    page,
  }) => {
    await loggedIn(page);
    await installPresenceMock(page, []);
    await installFriendsApi(page, { directory: [neo] });
    await installGlobalChatMock(page, {
      messages: [
        { id: 'm1', parentId: null, body: 'Hi', createdAt: T0, author: neo, replyCount: 0 },
        {
          id: 'm2',
          parentId: null,
          body: 'Mine',
          createdAt: T0 + 1,
          author: CHAT_ME,
          replyCount: 0,
        },
      ],
      hasMore: false,
    });
    const bodies = await installReportApi(page, [201, 429]);
    await page.route('https://discord.com/**', (route) => route.fulfill({ status: 500, body: '' }));
    await page.goto('/');
    const menuOf = async (id: string) => {
      await page
        .locator(`[data-testid="chat-message"][data-id="${id}"]`)
        .getByRole('button', { name: 'Message options' })
        .click();
      return page.getByRole('menu', { name: 'Message options' });
    };
    let menu = await menuOf('m2');
    await expect(menu.getByRole('menuitem', { name: 'Report' })).toHaveCount(0);
    await page.keyboard.press('Escape');

    menu = await menuOf('m1');
    await menu.getByRole('menuitem', { name: 'Report' }).click();
    const dialog = page.getByTestId('report-dialog');
    await expect(page.getByRole('heading', { name: 'Report Neo' })).toBeVisible();
    // Six reasons, "NSFW content" too (ADR-090).
    await expect(dialog.getByRole('radio')).toHaveCount(6);
    await expect(dialog.getByRole('radio', { name: 'NSFW content' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Send' })).toBeDisabled();
    await dialog.getByText('Verbal Abuse', { exact: true }).click();
    await expect(dialog.getByRole('radio', { name: 'Verbal Abuse' })).toBeChecked();
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByTestId('report-notice')).toHaveText('Thank you, your report was sent.');
    expect(bodies).toEqual([
      { userId: 'u-neo', reason: 'Verbal Abuse', context: 'chat', ref: 'm1' },
    ]);
    await page.getByTestId('report-dialog').getByRole('button', { name: 'Close' }).click();

    // A second report right away: the server's 429.
    menu = await menuOf('m1');
    await menu.getByRole('menuitem', { name: 'Report' }).click();
    await page.getByTestId('report-dialog').getByText('Spam', { exact: true }).click();
    await page.getByTestId('report-dialog').getByRole('button', { name: 'Send' }).click();
    await expect(page.getByTestId('report-notice')).toHaveText(
      'Too many reports, try again later.',
    );
    await page.getByTestId('report-dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('report-dialog')).toHaveCount(0);
  });

  test('from the opponent avatar menu: context game, ref = the game id', async ({ page }) => {
    const GAME_ID = 'g-report';
    const main = [...FIXTURE_DECK.main];
    const egg = [...FIXTURE_DECK.egg];
    await loggedIn(page);
    await installFriendsApi(page, {});
    const bodies = await installReportApi(page);
    await installColyseusMock(page, {
      gameId: GAME_ID,
      rps: RPS_DECIDED,
      snapshot: { seq: 9, state: { ...startedGame(main, egg, main, egg), bootStage: 3 } },
      info: {
        gameId: GAME_ID,
        format: 'standard',
        spectators: 0,
        seats: [
          { ...seatInfo('u-neo', 'Neo', 'terriermon', "Neo's deck"), mulliganDecided: true },
          { ...seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck'), mulliganDecided: true },
        ],
      },
    });
    await installPresenceMock(page, []);
    await page.goto(`/game/${GAME_ID}`);
    await page.getByTestId('opp-avatar-button').click();
    await page
      .getByRole('menu', { name: 'Player options for Neo' })
      .getByRole('menuitem', { name: 'Report' })
      .click();
    const dialog = page.getByTestId('report-dialog');
    await dialog.getByText('Slow Play', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByTestId('report-notice')).toBeVisible();
    expect(bodies).toEqual([
      { userId: 'u-neo', reason: 'Slow Play', context: 'game', ref: GAME_ID },
    ]);
  });
});

test.describe('reported-user warning', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const KEY = 'drasil.reportWarning';

  test('shows from 3 reports; dismissal stored; hidden below the threshold', async ({ page }) => {
    await page.clock.setFixedTime(T0);
    await loggedIn(page, { activeReports: 2 });
    await page.goto('/');
    await expect(page.getByTestId('header-name')).toBeVisible();
    await expect(page.getByTestId('report-warning')).toHaveCount(0);

    await page.unroute('**/api/me');
    await loggedIn(page, { activeReports: 3 });
    await page.reload();
    const warning = page.getByTestId('report-warning');
    await expect(warning).toBeVisible();
    await expect(page.getByTestId('report-warning-count')).toHaveText('3');
    await page.screenshot({ path: `${SHOTS}/report-warning.png` });
    await warning.getByRole('button', { name: 'Understood' }).click();
    await expect(warning).toHaveCount(0);
    expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!)).toEqual({
      dismissedAt: T0,
      countAtDismiss: 3,
    });
    await page.reload();
    await expect(page.getByTestId('header-name')).toBeVisible();
    await expect(page.getByTestId('report-warning')).toHaveCount(0);
  });

  test('re-shows only after 3 new reports AND a week', async ({ page }) => {
    await page.addInitScript(
      ([k, v]) => localStorage.setItem(k, v),
      [KEY, JSON.stringify({ dismissedAt: T0, countAtDismiss: 3 })],
    );
    // 3 new reports, but only 6 days later.
    await page.clock.setFixedTime(T0 + 6 * DAY);
    await loggedIn(page, { activeReports: 6 });
    await page.goto('/');
    await expect(page.getByTestId('header-name')).toBeVisible();
    await expect(page.getByTestId('report-warning')).toHaveCount(0);

    // A week later but only 2 new reports.
    await page.clock.setFixedTime(T0 + 8 * DAY);
    await page.unroute('**/api/me');
    await loggedIn(page, { activeReports: 5 });
    await page.reload();
    await expect(page.getByTestId('header-name')).toBeVisible();
    await expect(page.getByTestId('report-warning')).toHaveCount(0);

    // A week later and 3 new reports: shown again.
    await page.unroute('**/api/me');
    await loggedIn(page, { activeReports: 6 });
    await page.reload();
    await expect(page.getByTestId('report-warning')).toBeVisible();
  });
});

test.describe('live ban', () => {
  test('the presence ban push refetches /api/me and lands on the banned login screen', async ({
    page,
  }) => {
    let banned = false;
    await loggedIn(page);
    await page.unroute('**/api/me');
    await page.route('**/api/me', (route) =>
      route.fulfill(
        banned
          ? json({ error: 'banned', reason: null }, 403)
          : json({
              id: 'u1',
              discordId: '1',
              displayName: 'Tamer',
              avatarId: 'pteromon',
              isAdmin: false,
              activeReports: 0,
            }),
      ),
    );
    await installPresenceMock(page, []);
    await page.goto('/');
    await expect(page.getByTestId('header-name')).toBeVisible();
    banned = true;
    await pushPresenceEvent(page, 'onBanned', {});
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('alert')).toHaveText('This account is banned.');
  });
});
