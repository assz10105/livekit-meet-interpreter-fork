import { NextResponse } from 'next/server';

import {
  isBwsAccessTokenConfigured,
  isBwsCliAvailable,
  isBwsProjectIdConfigured,
} from '@/lib/server/bwsProbe';
import {
  getDefaults,
  maskOpenAiKey,
  readSecretsFile,
  resolveOpenAiApiKey,
} from '@/lib/server/interpreterSecretsStore';
import { requireAuthUser } from '@/lib/server/requireOwner';

export async function GET(request: Request) {
  const authGate = await requireAuthUser(request);
  if (authGate instanceof NextResponse) return authGate;

  const file = await readSecretsFile();
  const defaults = getDefaults();
  const key = await resolveOpenAiApiKey();
  const configured = !!key;
  return NextResponse.json({
    bwsCliAvailable: isBwsCliAvailable(),
    bwsAccessTokenConfigured: isBwsAccessTokenConfigured(),
    bwsProjectIdConfigured: isBwsProjectIdConfigured(),
    openaiKeyConfigured: configured,
    maskedOpenAIKey: configured ? maskOpenAiKey(key) : '',
    realtimeModel: file.realtimeModel ?? defaults.realtimeModel,
    enableSubtitles: file.enableSubtitles ?? defaults.enableSubtitles,
    enableTranslatedAudio: file.enableTranslatedAudio ?? defaults.enableTranslatedAudio,
    dailyLimit: file.dailyOpenAiAudioMinutesLimit ?? defaults.dailyOpenAiAudioMinutesLimit,
    hourlyLimit: file.hourlyOpenAiAudioMinutesLimit ?? defaults.hourlyOpenAiAudioMinutesLimit,
    usdTwdRate: file.usdTwdRate ?? defaults.usdTwdRate,
    realtimeModelFallback: file.realtimeModelFallback ?? defaults.realtimeModelFallback,
  });
}
