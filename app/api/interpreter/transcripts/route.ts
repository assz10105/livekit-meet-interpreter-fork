import { NextResponse } from 'next/server';

import { listTranscriptBasenames } from '@/lib/server/interpreterTranscriptsStore';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const roomName = searchParams.get('roomName') ?? '';
  if (!roomName.trim()) {
    return NextResponse.json({ error: 'missing_room' }, { status: 400 });
  }
  const files = await listTranscriptBasenames(roomName.trim());
  return NextResponse.json({ files });
}
