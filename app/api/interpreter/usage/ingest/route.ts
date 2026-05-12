import { NextResponse } from 'next/server';

import { addActiveAudioSeconds } from '@/lib/server/interpreterUsageStore';

/** Agent 回報有效音訊秒數（伺服器端累加；需簡單 shared secret 避免任意刷） */
export async function POST(request: Request) {
  const secret = process.env.INTERPRETER_USAGE_INGEST_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const b = body as { secret?: unknown; seconds?: unknown };
  if (b.secret !== secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const sec = Number(b.seconds);
  if (!Number.isFinite(sec) || sec <= 0 || sec > 120) {
    return NextResponse.json({ error: 'bad_seconds' }, { status: 400 });
  }
  const next = await addActiveAudioSeconds(Math.floor(sec));
  return NextResponse.json({ ok: true, activeAudioSecondsDay: next.activeAudioSecondsDay });
}
