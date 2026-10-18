export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 24;

/**
 * Trims, collapses inner whitespace runs to one space; `null` when the result is shorter than
 * `DISPLAY_NAME_MIN` or longer than `DISPLAY_NAME_MAX` characters.
 */
export function normalizeDisplayName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  const length = [...name].length;
  if (length < DISPLAY_NAME_MIN || length > DISPLAY_NAME_MAX) return null;
  return name;
}
