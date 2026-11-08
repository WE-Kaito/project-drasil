/**
 * Whether `error` is a Postgres unique violation (SQLSTATE 23505), optionally of `constraint`
 * (an index name). drizzle wraps driver errors (`DrizzleQueryError.cause`), so the cause chain is
 * searched too.
 */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth++) {
    const e = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (e.code === '23505') return constraint === undefined || e.constraint === constraint;
    current = e.cause;
  }
  return false;
}

/** The case-insensitive unique index on `users.display_name` (migration 0010, ADR-075). */
export const DISPLAY_NAME_INDEX = 'users_display_name_lower_idx';
