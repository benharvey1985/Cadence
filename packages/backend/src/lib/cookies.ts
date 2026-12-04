import { env } from '../config/env';

// The web refresh credential. Scoped to /api/auth so it never rides along with
// ordinary API calls; mobile keeps using the body token.
export const REFRESH_COOKIE = 'cadence_refresh';
export const REFRESH_COOKIE_PATH = '/api/auth';

const REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function cookieSecure(): boolean {
  if (env.COOKIE_SECURE !== undefined) return env.COOKIE_SECURE === 'true';
  return env.NODE_ENV === 'production';
}

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: cookieSecure(),
    path: REFRESH_COOKIE_PATH,
    maxAge: REFRESH_MAX_AGE_MS,
  };
}

// clearCookie must repeat the set-time path/flags or the browser keeps the old cookie.
export function clearRefreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: cookieSecure(),
    path: REFRESH_COOKIE_PATH,
  };
}

export function readRefreshCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === REFRESH_COOKIE) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}
