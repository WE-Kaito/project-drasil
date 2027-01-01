import {
  ADMIN_PAGE_SIZE,
  isAdminCustomCardFilter,
  nextAdminCursor,
  parseCustomCardNumber,
  type AdminCustomCardDto,
  type AdminCustomCardPage,
  parseAdminCursor,
  type AdminError,
  type AdminErrorCode,
  type AdminUserPage,
  type ReportDetails,
  type ReportedUserPage,
} from '@drasil/shared';
import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { isAdminDiscordId } from '../auth/admin';
import { requireSession, type SessionVariables } from '../auth/middleware';
import { requireAdmin } from '../auth/requireAdmin';
import {
  findUser,
  listBanned,
  listReported,
  reportDetails,
  searchUsers,
  setBanned,
} from '../reports/reportStore';
import { kickBannedUser } from '../rooms/banKick';
import { reloadApprovedCustomCards } from '../customCards/approvedCards';
import { toAdminCustomCardDto } from '../customCards/customCardDto';
import {
  deleteCustomCard,
  listAdminCustomCards,
  setCustomCardApproved,
} from '../customCards/customCardStore';
import { refreshDeckFormats } from '../db/deckFormats';

/*
 * REST `/api/admin/*` (ADR-083): admins only (`requireAdmin`, `ADMIN_DISCORD_IDS`). Every list
 * pages by `ADMIN_PAGE_SIZE` with an offset cursor (`nextCursor`; the client's infinite scroll).
 * Banning sets the flag (no reason) and kicks the user from every room at once (`kickBannedUser`).
 */

const STATUS: Record<AdminErrorCode, ContentfulStatusCode> = {
  forbidden: 403,
  not_found: 404,
  self: 400,
  admin: 400,
  invalid_cursor: 400,
};

/** Clock of the active-report window (tests move it). */
export const adminClock = { now: () => Date.now() };

/** Longest search text; longer input is cut (a display name or a Discord id is far shorter). */
const SEARCH_MAX = 64;

type Ctx = Context<{ Variables: SessionVariables }>;

const fail = (c: Ctx, error: AdminErrorCode) => c.json<AdminError>({ error }, STATUS[error]);

/** Fetches one row more than a page to learn whether another page follows. */
async function page<T>(
  offset: number,
  load: (offset: number, limit: number) => Promise<T[]>,
): Promise<{ items: T[]; nextCursor: string | null }> {
  const rows = await load(offset, ADMIN_PAGE_SIZE + 1);
  const hasMore = rows.length > ADMIN_PAGE_SIZE;
  return { items: rows.slice(0, ADMIN_PAGE_SIZE), nextCursor: nextAdminCursor(offset, hasMore) };
}

export const adminRoutes = new Hono<{ Variables: SessionVariables }>();

adminRoutes.use(requireSession);
adminRoutes.use(requireAdmin);

/** Display name contains `q` (case-insensitive) or the exact Discord id; empty `q` → no users. */
adminRoutes.get('/users', async (c) => {
  const offset = parseAdminCursor(c.req.query('cursor'));
  if (offset === null) return fail(c, 'invalid_cursor');
  const q = (c.req.query('q') ?? '').trim().slice(0, SEARCH_MAX);
  if (q === '') return c.json<AdminUserPage>({ users: [], nextCursor: null });
  const { items, nextCursor } = await page(offset, (o, l) => searchUsers(q, o, l));
  return c.json<AdminUserPage>({ users: items, nextCursor });
});

adminRoutes.get('/bans', async (c) => {
  const offset = parseAdminCursor(c.req.query('cursor'));
  if (offset === null) return fail(c, 'invalid_cursor');
  const { items, nextCursor } = await page(offset, listBanned);
  return c.json<AdminUserPage>({ users: items, nextCursor });
});

adminRoutes.post('/users/:id/ban', async (c) => {
  const userId = c.req.param('id');
  if (userId === c.get('user').id) return fail(c, 'self');
  const target = await findUser(userId);
  if (!target) return fail(c, 'not_found');
  if (isAdminDiscordId(target.discordId)) return fail(c, 'admin');
  if (!(await setBanned(target.id, true))) return fail(c, 'not_found');
  // The flag is set: no new join passes `onAuth`; now the open connections go.
  await kickBannedUser(target.id);
  return c.body(null, 204);
});

adminRoutes.delete('/users/:id/ban', async (c) => {
  const userId = c.req.param('id');
  if (!(await setBanned(userId, false))) return fail(c, 'not_found');
  return c.body(null, 204);
});

/** Every user with an active report: distinct reporters, total, newest (ADR-083). */
adminRoutes.get('/reports', async (c) => {
  const offset = parseAdminCursor(c.req.query('cursor'));
  if (offset === null) return fail(c, 'invalid_cursor');
  const now = adminClock.now();
  const { items, nextCursor } = await page(offset, (o, l) => listReported(now, o, l));
  return c.json<ReportedUserPage>({ users: items, nextCursor });
});

adminRoutes.get('/reports/:userId/details', async (c) => {
  const userId = c.req.param('userId');
  if (!(await findUser(userId))) return fail(c, 'not_found');
  return c.json<ReportDetails>(await reportDetails(userId, adminClock.now()));
});

/**
 * Custom cards (ADR-091), the review page: pending first (oldest first), then approved (newest
 * approval first); `status` = all | pending | approved.
 */
adminRoutes.get('/custom-cards', async (c) => {
  const offset = parseAdminCursor(c.req.query('cursor'));
  if (offset === null) return fail(c, 'invalid_cursor');
  const status = c.req.query('status') ?? 'all';
  if (!isAdminCustomCardFilter(status)) return c.json({ error: 'invalid_request' }, 400);
  const { items, nextCursor } = await page(offset, (o, l) => listAdminCustomCards(status, o, l));
  return c.json<AdminCustomCardPage>({ cards: items.map(toAdminCustomCardDto), nextCursor });
});

/**
 * An approval change reloads the approved set (the card index of the API and the game rooms) and
 * refreshes the decks' stored formats / traits in the background (a deck may hold the card).
 */
async function approvedSetChanged() {
  await reloadApprovedCustomCards();
  void refreshDeckFormats().catch((error: unknown) =>
    console.error('custom cards: refreshing deck formats failed', error),
  );
}

/** `{ approved: boolean }`: approve (by the session admin) or revoke. */
adminRoutes.put('/custom-cards/:number/approval', async (c) => {
  const id = parseCustomCardNumber(c.req.param('number'));
  if (id === null) return fail(c, 'not_found');
  const body: unknown = await c.req.json().catch(() => null);
  const approved =
    typeof body === 'object' && body !== null ? (body as { approved?: unknown }).approved : null;
  if (typeof approved !== 'boolean') return c.json({ error: 'invalid_request' }, 400);
  const row = await setCustomCardApproved(
    id,
    approved,
    c.get('user').id,
    new Date(adminClock.now()),
  );
  if (!row) return fail(c, 'not_found');
  await approvedSetChanged();
  const dto: Pick<AdminCustomCardDto, 'number' | 'approved' | 'approvedAt'> = {
    number: c.req.param('number'),
    approved: row.approved,
    approvedAt: row.approvedAt?.toISOString() ?? null,
  };
  return c.json(dto);
});

/** Deletes any custom card; decks keep the number (it resolves to the fallback card). */
adminRoutes.delete('/custom-cards/:number', async (c) => {
  const id = parseCustomCardNumber(c.req.param('number'));
  if (id === null) return fail(c, 'not_found');
  if (!(await deleteCustomCard(id))) return fail(c, 'not_found');
  await approvedSetChanged();
  return c.body(null, 204);
});
