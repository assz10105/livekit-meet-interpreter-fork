import { NextResponse } from 'next/server';

import type { ChatHistoryRow } from '@/lib/chatHistoryTypes';
import { appendChatHistoryLine, readRecentChatHistory } from '@/lib/server/chatHistoryStore';

const DEFAULT_LIMIT = 200;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const roomName = searchParams.get('roomName')?.trim() ?? '';
  if (!roomName) {
    return NextResponse.json({ error: 'missing_room' }, { status: 400 });
  }
  const limitRaw = searchParams.get('limit');
  const limit = Math.min(
    500,
    Math.max(1, limitRaw ? Number.parseInt(limitRaw, 10) || DEFAULT_LIMIT : DEFAULT_LIMIT),
  );
  try {
    const messages = await readRecentChatHistory(roomName, limit);
    return NextResponse.json({ messages });
  } catch {
    return NextResponse.json({ error: 'read_failed' }, { status: 500 });
  }
}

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
  const roomName = typeof b.roomName === 'string' ? b.roomName.trim() : '';
  const id = typeof b.id === 'string' ? b.id : '';
  const senderIdentity = typeof b.senderIdentity === 'string' ? b.senderIdentity : '';
  const senderName = typeof b.senderName === 'string' ? b.senderName : '';
  const message = typeof b.message === 'string' ? b.message : '';
  const ts = typeof b.timestamp === 'number' && Number.isFinite(b.timestamp) ? b.timestamp : NaN;
  if (!roomName || !id || !senderIdentity || !message.trim()) {
    return NextResponse.json({ error: 'missing_fields' }, { status: 400 });
  }
  if (!Number.isFinite(ts)) {
    return NextResponse.json({ error: 'bad_timestamp' }, { status: 400 });
  }
  const row: ChatHistoryRow = {
    id,
    roomName,
    senderIdentity,
    senderName: senderName || senderIdentity,
    message: message.trim(),
    timestamp: ts,
    isLocal: typeof b.isLocal === 'boolean' ? b.isLocal : undefined,
    attributes:
      b.attributes && typeof b.attributes === 'object' && !Array.isArray(b.attributes)
        ? (b.attributes as Record<string, unknown>)
        : undefined,
  };
  try {
    await appendChatHistoryLine(roomName, row);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'append_failed' }, { status: 500 });
  }
}
