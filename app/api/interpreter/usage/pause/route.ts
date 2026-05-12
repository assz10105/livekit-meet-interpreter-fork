import { NextResponse } from 'next/server';

import { setPaused } from '@/lib/server/interpreterUsageStore';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const paused = Boolean((body as { paused?: unknown }).paused);
  const reason = typeof (body as { reason?: unknown }).reason === 'string' ? (body as { reason: string }).reason : undefined;
  const next = await setPaused(paused, reason);
  return NextResponse.json({ ok: true, paused: next.paused });
}
