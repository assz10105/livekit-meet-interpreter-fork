import { NextResponse } from 'next/server';

import { assertRoomMatchesDefault } from '@/lib/server/assertDefaultRoom';
import { listTranscriptBasenames } from '@/lib/server/interpreterTranscriptsStore';
import { requireAuthUser } from '@/lib/server/requireOwner';

export async function GET(request: Request) {
  const authGate = await requireAuthUser(request);
  if (authGate instanceof NextResponse) return authGate;

  const { searchParams } = new URL(request.url);
  const roomName = searchParams.get('roomName') ?? '';
  if (!roomName.trim()) {
    return NextResponse.json({ error: 'missing_room' }, { status: 400 });
  }
  const roomErr = assertRoomMatchesDefault(roomName.trim());
  if (roomErr) return roomErr;
  const files = await listTranscriptBasenames(roomName.trim());
  return NextResponse.json({ files });
}
