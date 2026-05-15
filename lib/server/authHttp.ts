import type { NextRequest } from 'next/server';

export const MEET_SESSION_COOKIE = 'lk_meet_session';

const SESSION_MS = 14 * 24 * 60 * 60 * 1000;

export function getSessionTtlMs(): number {
  return SESSION_MS;
}

export function isSecureRequest(request: Request): boolean {
  if (process.env.NODE_ENV === 'production') return true;
  const h = request.headers.get('x-forwarded-proto');
  return h === 'https';
}

export function readSessionTokenFromRequest(request: NextRequest | Request): string | null {
  const cookie = request.headers.get('cookie');
  if (!cookie) return null;
  const parts = cookie.split(';').map((c) => c.trim());
  for (const p of parts) {
    if (p.startsWith(`${MEET_SESSION_COOKIE}=`)) {
      return decodeURIComponent(p.slice(MEET_SESSION_COOKIE.length + 1));
    }
  }
  return null;
}

export function buildSessionCookieHeader(token: string, expiresAtMs: number, request: Request): string {
  const secure = isSecureRequest(request);
  const exp = new Date(expiresAtMs).toUTCString();
  const parts = [
    `${MEET_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Expires=${exp}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(request: Request): string {
  const secure = isSecureRequest(request);
  const parts = [`${MEET_SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}
