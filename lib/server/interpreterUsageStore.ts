import fs from 'fs/promises';
import path from 'path';

import { getLabRoot } from '@/lib/server/labRoot';
import { readSecretsFile } from '@/lib/server/interpreterSecretsStore';

export const USD_PER_OPENAI_AUDIO_MINUTE = 0.034;

export type UsageState = {
  version: 1;
  dayKey: string;
  monthKey: string;
  activeAudioSecondsDay: number;
  activeAudioSecondsMonth: number;
  paused: boolean;
  pauseReason?: string;
  lastUpdated: string;
};

function usagePath(): string {
  return path.join(getLabRoot(), 'data', 'usage', 'interpreter-usage.json');
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function monthKey(d: Date): string {
  return d.toISOString().slice(0, 7);
}

export async function readUsageState(): Promise<UsageState> {
  const now = new Date();
  const p = usagePath();
  try {
    const raw = await fs.readFile(p, 'utf-8');
    const data = JSON.parse(raw) as UsageState;
    if (!data || data.version !== 1) throw new Error('bad');
    if (data.dayKey !== dayKey(now)) {
      return {
        ...data,
        dayKey: dayKey(now),
        activeAudioSecondsDay: 0,
        monthKey: monthKey(now),
        lastUpdated: now.toISOString(),
      };
    }
    if (data.monthKey !== monthKey(now)) {
      return {
        ...data,
        monthKey: monthKey(now),
        activeAudioSecondsMonth: 0,
        lastUpdated: now.toISOString(),
      };
    }
    return data;
  } catch {
    return {
      version: 1,
      dayKey: dayKey(now),
      monthKey: monthKey(now),
      activeAudioSecondsDay: 0,
      activeAudioSecondsMonth: 0,
      paused: false,
      lastUpdated: now.toISOString(),
    };
  }
}

export async function writeUsageState(next: UsageState): Promise<void> {
  const p = usagePath();
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(next, null, 2), 'utf-8');
}

export async function addActiveAudioSeconds(seconds: number): Promise<UsageState> {
  const cur = await readUsageState();
  const next: UsageState = {
    ...cur,
    activeAudioSecondsDay: cur.activeAudioSecondsDay + seconds,
    activeAudioSecondsMonth: cur.activeAudioSecondsMonth + seconds,
    lastUpdated: new Date().toISOString(),
  };
  await writeUsageState(next);
  return next;
}

export async function setPaused(paused: boolean, reason?: string): Promise<UsageState> {
  const cur = await readUsageState();
  const next: UsageState = {
    ...cur,
    paused,
    pauseReason: paused ? reason ?? 'manual' : undefined,
    lastUpdated: new Date().toISOString(),
  };
  await writeUsageState(next);
  return next;
}

export async function devResetUsage(): Promise<UsageState> {
  const now = new Date();
  const next: UsageState = {
    version: 1,
    dayKey: dayKey(now),
    monthKey: monthKey(now),
    activeAudioSecondsDay: 0,
    activeAudioSecondsMonth: 0,
    paused: false,
    lastUpdated: now.toISOString(),
  };
  await writeUsageState(next);
  return next;
}

export async function computeUsagePublic() {
  const [usage, secrets] = await Promise.all([readUsageState(), readSecretsFile()]);
  const usdTwd = secrets.usdTwdRate ?? 32;
  const dailyLimitMin = secrets.dailyOpenAiAudioMinutesLimit ?? 600;
  const hourlyLimitMin = secrets.hourlyOpenAiAudioMinutesLimit ?? 60;
  const dayMin = usage.activeAudioSecondsDay / 60.0;
  const monthMin = usage.activeAudioSecondsMonth / 60.0;
  const estUsdDay = dayMin * USD_PER_OPENAI_AUDIO_MINUTE;
  const estUsdMonth = monthMin * USD_PER_OPENAI_AUDIO_MINUTE;
  const warn80Day = dayMin >= dailyLimitMin * 0.8;
  const warn100Day = dayMin >= dailyLimitMin;
  const warn80Hour = false;
  return {
    paused: usage.paused,
    pauseReason: usage.pauseReason ?? '',
    dayMinutes: Math.round(dayMin * 100) / 100,
    monthMinutes: Math.round(monthMin * 100) / 100,
    dailyLimitMinutes: dailyLimitMin,
    hourlyLimitMinutes: hourlyLimitMin,
    estUsdDay: Math.round(estUsdDay * 10000) / 10000,
    estUsdMonth: Math.round(estUsdMonth * 10000) / 10000,
    estTwdDay: Math.round(estUsdDay * usdTwd),
    estTwdMonth: Math.round(estUsdMonth * usdTwd),
    usdTwdRate: usdTwd,
    warn80Day,
    warn100Day,
    warn80Hour,
    remainingDayMinutes: Math.max(0, Math.round((dailyLimitMin - dayMin) * 100) / 100),
    note: '金額為估算（USD/TWD 與每分鐘費率取自設定）。',
  };
}
