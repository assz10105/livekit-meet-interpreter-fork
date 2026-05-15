import { NextResponse } from 'next/server';

import { buildSessionCookieHeader } from '@/lib/server/authHttp';
import { createSessionRecord, registerMember, recordPresence } from '@/lib/server/authService';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  try {
    const user = await registerMember({
      username: String(b.username ?? ''),
      password: String(b.password ?? ''),
      displayName: String(b.displayName ?? ''),
      inviteCode: String(b.inviteCode ?? ''),
    });
    const sess = await createSessionRecord(user.id);
    await recordPresence({
      ts: new Date().toISOString(),
      type: 'login',
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    });
    const res = NextResponse.json({
      ok: true,
      user: { id: user.id, username: user.username, displayName: user.displayName, role: user.role },
    });
    res.headers.append('Set-Cookie', buildSessionCookieHeader(sess.token, sess.expiresAt, request));
    return res;
  } catch (e) {
    const code = e instanceof Error ? e.message : 'error';
    const map: Record<string, number> = {
      owner_required_first: 409,
      invalid_invite: 400,
      invite_expired: 400,
      invite_exhausted: 400,
      username_taken: 409,
      invalid_username: 400,
      invalid_display_name: 400,
      weak_password: 400,
    };
    return NextResponse.json({ error: code }, { status: map[code] ?? 400 });
  }
}
