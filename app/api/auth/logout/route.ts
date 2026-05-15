import { NextResponse } from 'next/server';

import { buildClearSessionCookieHeader, readSessionTokenFromRequest } from '@/lib/server/authHttp';
import { logoutByToken, recordPresence } from '@/lib/server/authService';
import { getAuthUser } from '@/lib/server/requireOwner';

export async function POST(request: Request) {
  const token = readSessionTokenFromRequest(request);
  const user = await getAuthUser(request);
  await logoutByToken(token);
  if (user) {
    await recordPresence({
      ts: new Date().toISOString(),
      type: 'logout',
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    });
  }
  const res = NextResponse.json({ ok: true });
  res.headers.append('Set-Cookie', buildClearSessionCookieHeader(request));
  return res;
}
