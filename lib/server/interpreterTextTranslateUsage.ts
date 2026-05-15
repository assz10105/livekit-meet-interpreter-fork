import fs from 'fs/promises';
import path from 'path';

import { getLabRoot } from '@/lib/server/labRoot';

/**
 * #87：打字翻譯每日呼叫次數計數器（簡單 JSON 落地）。
 *
 * 與 OpenAI Realtime usage 分開：計價單位不同（chat completions 以 token 計，且很便宜），
 * 因此不混進 `data/usage/openai-*.json`。
 */
function getUsagePath(date: string): string {
  return path.join(getLabRoot(), 'data', 'usage', `text-translate-${date}.json`);
}

function todayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

type DailyCounter = { count: number };

async function readCounter(date: string): Promise<DailyCounter> {
  try {
    const raw = await fs.readFile(getUsagePath(date), 'utf-8');
    const parsed = JSON.parse(raw) as { count?: unknown };
    const count = typeof parsed.count === 'number' && Number.isFinite(parsed.count) ? parsed.count : 0;
    return { count: Math.max(0, Math.floor(count)) };
  } catch {
    return { count: 0 };
  }
}

async function writeCounter(date: string, counter: DailyCounter): Promise<void> {
  const file = getUsagePath(date);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(counter, null, 2), 'utf-8');
}

export async function getDailyTextTranslationCount(now: Date = new Date()): Promise<number> {
  const counter = await readCounter(todayKey(now));
  return counter.count;
}

/**
 * 在實際呼叫 OpenAI 前後使用：先呼叫 `incrementDailyTextTranslationCount` 取得遞增後的數值，
 * 若超過 `limit` 應立刻回 429（呼叫端會把計數還原以避免漏算）。
 */
export async function incrementDailyTextTranslationCount(
  now: Date = new Date(),
): Promise<number> {
  const date = todayKey(now);
  const cur = await readCounter(date);
  const next = { count: cur.count + 1 };
  await writeCounter(date, next);
  return next.count;
}

export async function decrementDailyTextTranslationCount(
  now: Date = new Date(),
): Promise<number> {
  const date = todayKey(now);
  const cur = await readCounter(date);
  const next = { count: Math.max(0, cur.count - 1) };
  await writeCounter(date, next);
  return next.count;
}
