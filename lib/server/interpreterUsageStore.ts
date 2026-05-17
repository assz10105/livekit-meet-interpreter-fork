import fs from 'fs/promises';
import path from 'path';

import { getLabRoot } from '@/lib/server/labRoot';
import { readSecretsFile } from '@/lib/server/interpreterSecretsStore';

export const USD_PER_OPENAI_AUDIO_MINUTE = 0.034;

/** Translator Agent 累計分鐘的時區（決定「今日／本月」如何切）；可由 env 覆寫，預設 Asia/Taipei。 */
export const DEFAULT_INTERPRETER_USAGE_TZ = 'Asia/Taipei';

export type UsageState = {
  version: 1;
  /** 對應 `getDayKey(now, tz)` 的 `YYYY-MM-DD` */
  dayKey: string;
  /** 對應 `getMonthKey(now, tz)` 的 `YYYY-MM` */
  monthKey: string;
  activeAudioSecondsDay: number;
  activeAudioSecondsMonth: number;
  paused: boolean;
  pauseReason?: string;
  /** ISO timestamp 最後一次 Agent ingest 成功時間；無歷史紀錄時為 null。 */
  lastIngestAt: string | null;
  lastUpdated: string;
};

export type UsageIngestLogEntry = {
  receivedAt: string;
  seconds: number;
  source: string;
  activeAudioSecondsDay: number;
  activeAudioSecondsMonth: number;
};

export function getInterpreterUsageTimezone(): string {
  const v = process.env.INTERPRETER_USAGE_TZ?.trim();
  return v && v.length > 0 ? v : DEFAULT_INTERPRETER_USAGE_TZ;
}

function usagePath(): string {
  return path.join(getLabRoot(), 'data', 'usage', 'interpreter-usage.json');
}

function ingestLogPath(dayKey: string): string {
  return path.join(getLabRoot(), 'data', 'usage', `interpreter-usage-ingest-${dayKey}.jsonl`);
}

/**
 * 用 `Intl.DateTimeFormat` 取得指定時區的 `YYYY-MM-DD`。
 * Node 沒有 ICU 時，`en-CA` locale 不一定存在；fallback 到 UTC `toISOString` 切片。
 */
export function getDayKey(d: Date, tz: string = getInterpreterUsageTimezone()): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const text = fmt.format(d);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    return text.slice(0, 10);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function getMonthKey(d: Date, tz: string = getInterpreterUsageTimezone()): string {
  return getDayKey(d, tz).slice(0, 7);
}

export async function readUsageState(now: Date = new Date()): Promise<UsageState> {
  const tz = getInterpreterUsageTimezone();
  const todayKey = getDayKey(now, tz);
  const thisMonthKey = getMonthKey(now, tz);
  const p = usagePath();

  let data: Partial<UsageState> | null = null;
  try {
    const raw = await fs.readFile(p, 'utf-8');
    data = JSON.parse(raw) as Partial<UsageState>;
  } catch {
    data = null;
  }

  if (!data || data.version !== 1) {
    return {
      version: 1,
      dayKey: todayKey,
      monthKey: thisMonthKey,
      activeAudioSecondsDay: 0,
      activeAudioSecondsMonth: 0,
      paused: false,
      lastIngestAt: null,
      lastUpdated: now.toISOString(),
    };
  }

  let next: UsageState = {
    version: 1,
    dayKey: typeof data.dayKey === 'string' ? data.dayKey : todayKey,
    monthKey: typeof data.monthKey === 'string' ? data.monthKey : thisMonthKey,
    activeAudioSecondsDay: Number(data.activeAudioSecondsDay) || 0,
    activeAudioSecondsMonth: Number(data.activeAudioSecondsMonth) || 0,
    paused: Boolean(data.paused),
    pauseReason: typeof data.pauseReason === 'string' ? data.pauseReason : undefined,
    lastIngestAt:
      typeof data.lastIngestAt === 'string'
        ? data.lastIngestAt
        : data.lastIngestAt === null
          ? null
          : null,
    lastUpdated: typeof data.lastUpdated === 'string' ? data.lastUpdated : now.toISOString(),
  };

  let mutated = false;
  if (next.dayKey !== todayKey) {
    next = { ...next, dayKey: todayKey, activeAudioSecondsDay: 0, lastUpdated: now.toISOString() };
    mutated = true;
  }
  if (next.monthKey !== thisMonthKey) {
    next = {
      ...next,
      monthKey: thisMonthKey,
      activeAudioSecondsMonth: 0,
      lastUpdated: now.toISOString(),
    };
    mutated = true;
  }

  if (mutated) {
    await writeUsageState(next);
  }
  return next;
}

export async function writeUsageState(next: UsageState): Promise<void> {
  const p = usagePath();
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(next, null, 2), 'utf-8');
}

export async function addActiveAudioSeconds(
  seconds: number,
  options?: { source?: string; now?: Date },
): Promise<UsageState> {
  const now = options?.now ?? new Date();
  const cur = await readUsageState(now);
  const next: UsageState = {
    ...cur,
    activeAudioSecondsDay: cur.activeAudioSecondsDay + seconds,
    activeAudioSecondsMonth: cur.activeAudioSecondsMonth + seconds,
    lastIngestAt: now.toISOString(),
    lastUpdated: now.toISOString(),
  };
  await writeUsageState(next);
  await appendUsageIngestLog({
    receivedAt: now.toISOString(),
    seconds,
    source: options?.source ?? 'agent',
    activeAudioSecondsDay: next.activeAudioSecondsDay,
    activeAudioSecondsMonth: next.activeAudioSecondsMonth,
  });
  return next;
}

export async function appendUsageIngestLog(entry: UsageIngestLogEntry): Promise<void> {
  const dayKey = getDayKey(new Date(entry.receivedAt));
  const p = ingestLogPath(dayKey);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.appendFile(p, `${JSON.stringify(entry)}\n`, 'utf-8');
}

export async function setPaused(paused: boolean, reason?: string): Promise<UsageState> {
  const cur = await readUsageState();
  const next: UsageState = {
    ...cur,
    paused,
    pauseReason: paused ? (reason ?? 'manual') : undefined,
    lastUpdated: new Date().toISOString(),
  };
  await writeUsageState(next);
  return next;
}

/** 重置今日／本月累計分鐘；保留 `paused` 與 `lastIngestAt`，方便診斷上一次 ingest 在何時。 */
export async function resetUsage(options?: {
  keepIngestStamp?: boolean;
  now?: Date;
}): Promise<UsageState> {
  const now = options?.now ?? new Date();
  const tz = getInterpreterUsageTimezone();
  const cur = await readUsageState(now).catch(() => null);
  const next: UsageState = {
    version: 1,
    dayKey: getDayKey(now, tz),
    monthKey: getMonthKey(now, tz),
    activeAudioSecondsDay: 0,
    activeAudioSecondsMonth: 0,
    paused: cur?.paused ?? false,
    pauseReason: cur?.pauseReason,
    lastIngestAt: options?.keepIngestStamp ? (cur?.lastIngestAt ?? null) : null,
    lastUpdated: now.toISOString(),
  };
  await writeUsageState(next);
  return next;
}

/** 舊名相容：dev-reset endpoint 仍呼叫此函式。 */
export async function devResetUsage(): Promise<UsageState> {
  return resetUsage();
}

export async function computeUsagePublic(options?: { now?: Date }) {
  const now = options?.now ?? new Date();
  const [usage, secrets] = await Promise.all([readUsageState(now), readSecretsFile()]);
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
    lastIngestAt: usage.lastIngestAt,
    sourceTimezone: getInterpreterUsageTimezone(),
  };
}
