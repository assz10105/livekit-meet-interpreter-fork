import { NextResponse } from 'next/server';

import { readSecretsFile, writeSecretsFile } from '@/lib/server/interpreterSecretsStore';
import { requireOwnerUser } from '@/lib/server/requireOwner';

export async function POST(request: Request) {
  const ownerGate = await requireOwnerUser(request);
  if (ownerGate instanceof NextResponse) return ownerGate;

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
  const cur = await readSecretsFile();
  await writeSecretsFile({
    ...cur,
    realtimeModel: typeof b.realtimeModel === 'string' ? b.realtimeModel : cur.realtimeModel,
    realtimeModelFallback:
      typeof b.realtimeModelFallback === 'string' ? b.realtimeModelFallback : cur.realtimeModelFallback,
    enableSubtitles: typeof b.enableSubtitles === 'boolean' ? b.enableSubtitles : cur.enableSubtitles,
    enableTranslatedAudio:
      typeof b.enableTranslatedAudio === 'boolean' ? b.enableTranslatedAudio : cur.enableTranslatedAudio,
    dailyOpenAiAudioMinutesLimit:
      typeof b.dailyOpenAiAudioMinutesLimit === 'number' ? b.dailyOpenAiAudioMinutesLimit : cur.dailyOpenAiAudioMinutesLimit,
    hourlyOpenAiAudioMinutesLimit:
      typeof b.hourlyOpenAiAudioMinutesLimit === 'number'
        ? b.hourlyOpenAiAudioMinutesLimit
        : cur.hourlyOpenAiAudioMinutesLimit,
    usdTwdRate: typeof b.usdTwdRate === 'number' ? b.usdTwdRate : cur.usdTwdRate,
  });
  return NextResponse.json({ ok: true });
}
