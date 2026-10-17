import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { CookieOptions } from 'hono/utils/cookie';
import { env } from '../env';

export const SESSION_COOKIE = 'drasil_session';
export const OAUTH_STATE_COOKIE = 'drasil_oauth_state';
export const OAUTH_VERIFIER_COOKIE = 'drasil_oauth_verifier';
const OAUTH_COOKIE_MAX_AGE_S = 600;

function baseOptions(): CookieOptions {
  return {
    httpOnly: true,
    path: '/',
    sameSite: 'Lax',
    secure: env.isProduction,
    ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
  };
}

export function getSessionToken(c: Context): string | undefined {
  return getCookie(c, SESSION_COOKIE);
}

/** Sets the session cookie; Max-Age tracks the session's expiry so a sliding refresh extends it. */
export function setSessionCookie(c: Context, token: string, expiresAt: Date, now: Date): void {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  setCookie(c, SESSION_COOKIE, token, { ...baseOptions(), maxAge });
}

export function deleteSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, baseOptions());
}

export function setOAuthCookies(c: Context, state: string, codeVerifier: string): void {
  const options = { ...baseOptions(), maxAge: OAUTH_COOKIE_MAX_AGE_S };
  setCookie(c, OAUTH_STATE_COOKIE, state, options);
  setCookie(c, OAUTH_VERIFIER_COOKIE, codeVerifier, options);
}

export function getOAuthCookies(c: Context): { state?: string; codeVerifier?: string } {
  return {
    state: getCookie(c, OAUTH_STATE_COOKIE),
    codeVerifier: getCookie(c, OAUTH_VERIFIER_COOKIE),
  };
}

export function deleteOAuthCookies(c: Context): void {
  deleteCookie(c, OAUTH_STATE_COOKIE, baseOptions());
  deleteCookie(c, OAUTH_VERIFIER_COOKIE, baseOptions());
}
