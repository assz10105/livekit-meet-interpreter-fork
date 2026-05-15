import { NextResponse } from 'next/server';

import { getDefaultRoomName } from '@/lib/server/defaultRoom';

export function assertRoomMatchesDefault(roomName: string): NextResponse | null {
  const allowed = getDefaultRoomName();
  if (roomName.trim() !== allowed) {
    return NextResponse.json({ error: 'room_mismatch', defaultRoomName: allowed }, { status: 403 });
  }
  return null;
}
