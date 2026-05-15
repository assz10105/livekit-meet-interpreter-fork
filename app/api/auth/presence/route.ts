import { NextResponse } from 'next/server';

import { readRecentPresence } from '@/lib/server/authStore';
import { recordPresence } from '@/lib/server/authService';
import { getDefaultRoomName } from '@/lib/server/defaultRoom';
import { requireAuthUser } from '@/lib/server/requireOwner';

import type { PresenceEventType } from '@/lib/server/authTypes';

export async function GET(request: Request) {
  const gate = await requireAuthUser(request);
  if (gate instanceof NextResponse) return gate;
  if (gate.role !== 'owner') {
    return NextResponse.json({ events: [], historyRestricted: true });
  }
  const { searchParams } = new URL(request.url);
  const limitRaw = searchParams.get('limit');
  const limit = Math.min(500, Math.max(1, limitRaw ? Number.parseInt(limitRaw, 10) || 80 : 80));
  const rows = await readRecentPresence(limit);
  return NextResponse.json({ events: rows, historyRestricted: false });
}

export async function POST(request: Request) {
  const gate = await requireAuthUser(request);
  if (gate instanceof NextResponse) return gate;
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
  const type = String(b.type ?? '') as PresenceEventType;
  if (!['join_room', 'leave_room'].includes(type)) {
    return NextResponse.json({ error: 'bad_type' }, { status: 400 });
  }
  const roomName = typeof b.roomName === 'string' ? b.roomName.trim() : getDefaultRoomName();
  await recordPresence({
    ts: new Date().toISOString(),
    type,
    userId: gate.id,
    username: gate.username,
    displayName: gate.displayName,
    role: gate.role,
    roomName,
  });
  return NextResponse.json({ ok: true });
}
