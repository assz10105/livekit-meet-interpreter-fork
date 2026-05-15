import { NextResponse } from 'next/server';

import { assertRoomMatchesDefault } from '@/lib/server/assertDefaultRoom';
import {
  deleteTranscriptFile,
  readTranscriptJsonlLines,
  transcriptsToCsv,
  transcriptsToMarkdown,
} from '@/lib/server/interpreterTranscriptsStore';
import { requireAuthUser, requireOwnerUser } from '@/lib/server/requireOwner';

export async function GET(request: Request) {
  const authGate = await requireAuthUser(request);
  if (authGate instanceof NextResponse) return authGate;

  const { searchParams } = new URL(request.url);
  const roomName = searchParams.get('roomName') ?? '';
  const basename = searchParams.get('basename') ?? '';
  const format = (searchParams.get('format') ?? 'json').toLowerCase();
  if (!roomName.trim()) {
    return NextResponse.json({ error: 'missing_room' }, { status: 400 });
  }
  if (!basename.trim()) {
    return NextResponse.json({ error: 'missing_basename' }, { status: 400 });
  }
  const roomErr = assertRoomMatchesDefault(roomName.trim());
  if (roomErr) return roomErr;
  try {
    const rows = await readTranscriptJsonlLines(roomName.trim(), basename.trim());
    if (format === 'json') {
      return NextResponse.json(rows, { status: 200 });
    }
    if (format === 'csv') {
      const body = transcriptsToCsv(rows);
      return new NextResponse(body, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(basename.replace(/\.jsonl$/i, ''))}.csv"`,
        },
      });
    }
    if (format === 'markdown' || format === 'md') {
      const body = transcriptsToMarkdown(rows);
      return new NextResponse(body, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(basename.replace(/\.jsonl$/i, ''))}.md"`,
        },
      });
    }
    return NextResponse.json({ error: 'bad_format' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }
}

export async function DELETE(request: Request) {
  const ownerGate = await requireOwnerUser(request);
  if (ownerGate instanceof NextResponse) return ownerGate;

  const { searchParams } = new URL(request.url);
  const roomName = searchParams.get('roomName') ?? '';
  const basename = searchParams.get('basename') ?? '';
  if (!roomName.trim() || !basename.trim()) {
    return NextResponse.json({ error: 'missing_param' }, { status: 400 });
  }
  const roomErr = assertRoomMatchesDefault(roomName.trim());
  if (roomErr) return roomErr;
  try {
    await deleteTranscriptFile(roomName.trim(), basename.trim());
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'delete_failed' }, { status: 400 });
  }
}
