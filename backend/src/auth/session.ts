import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { sessions, users, type Session, type User } from '../db/schema';

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;
/** Sliding expiry: a session with less than this left is extended on validation. */
export const SESSION_REFRESH_THRESHOLD_MS = 15 * DAY_MS;

// ---- pure helpers ----

/** 32 random bytes, base64url (43 chars). This raw token lives only in the cookie. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/** sha256 hex of the token; used as `sessions.id`. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function isExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime();
}

export function needsRefresh(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() - now.getTime() < SESSION_REFRESH_THRESHOLD_MS;
}

export function newExpiry(now: Date): Date {
  return new Date(now.getTime() + SESSION_TTL_MS);
}

// ---- DB operations ----

export async function createSession(
  userId: string,
  now: Date,
): Promise<{ token: string; session: Session }> {
  const token = generateToken();
  const session: Session = {
    id: hashToken(token),
    userId,
    expiresAt: newExpiry(now),
    createdAt: now,
  };
  await db.insert(sessions).values(session);
  return { token, session };
}

export async function validateSessionToken(
  token: string,
  now: Date,
): Promise<{ session: Session; user: User } | null> {
  const id = hashToken(token);
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.id, id));
  if (!row) return null;
  const { session, user } = row;
  if (isExpired(session.expiresAt, now)) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  if (needsRefresh(session.expiresAt, now)) {
    session.expiresAt = newExpiry(now);
    await db.update(sessions).set({ expiresAt: session.expiresAt }).where(eq(sessions.id, id));
  }
  return { session, user };
}

export async function invalidateSession(token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
}
