import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';

import { getInterpreterSecretsPath } from '@/lib/server/labRoot';

export type InterpreterSecretsFile = {
  openaiApiKey?: string;
  realtimeModel?: string;
  realtimeModelFallback?: string;
  enableSubtitles?: boolean;
  enableTranslatedAudio?: boolean;
  dailyOpenAiAudioMinutesLimit?: number;
  hourlyOpenAiAudioMinutesLimit?: number;
  usdTwdRate?: number;
  /** #87：AI 面板「打字翻譯」每日呼叫次數上限（per-room 還沒拆，先用全域）。 */
  dailyTextTranslationLimit?: number;
  /** #87：打字翻譯使用的便宜聊天模型；可被 `OPENAI_TEXT_TRANSLATE_MODEL` 環境變數覆蓋。 */
  textTranslateModel?: string;
};

const DEFAULTS: Required<
  Pick<
    InterpreterSecretsFile,
    | 'realtimeModel'
    | 'realtimeModelFallback'
    | 'enableSubtitles'
    | 'enableTranslatedAudio'
    | 'dailyOpenAiAudioMinutesLimit'
    | 'hourlyOpenAiAudioMinutesLimit'
    | 'usdTwdRate'
    | 'dailyTextTranslationLimit'
    | 'textTranslateModel'
  >
> = {
  realtimeModel: 'gpt-realtime-translate',
  realtimeModelFallback: 'gpt-realtime-2',
  enableSubtitles: true,
  enableTranslatedAudio: false,
  dailyOpenAiAudioMinutesLimit: 600,
  hourlyOpenAiAudioMinutesLimit: 60,
  usdTwdRate: 32,
  dailyTextTranslationLimit: 200,
  textTranslateModel: 'gpt-4o-mini',
};

export function maskOpenAiKey(key: string | undefined): string {
  if (!key) return '';
  const tail = key.length >= 4 ? key.slice(-4) : '****';
  return `sk-****${tail}`;
}

async function ensureDir(filePath: string) {
  await mkdir(path.dirname(filePath), { recursive: true });
}

export async function readSecretsFile(): Promise<InterpreterSecretsFile> {
  const p = getInterpreterSecretsPath();
  try {
    const raw = await readFile(p, 'utf-8');
    const parsed = JSON.parse(raw) as InterpreterSecretsFile;
    return { ...DEFAULTS, ...parsed };
  } catch {
    return { ...DEFAULTS };
  }
}

export async function writeSecretsFile(next: InterpreterSecretsFile): Promise<void> {
  const p = getInterpreterSecretsPath();
  await ensureDir(p);
  const merged = { ...(await readSecretsFile()), ...next };
  await writeFile(p, JSON.stringify(merged, null, 2), 'utf-8');
}

export async function clearOpenAiKey(): Promise<void> {
  const cur = await readSecretsFile();
  const { openaiApiKey: _drop, ...rest } = cur;
  await writeSecretsFile(rest);
}

export function getDefaults() {
  return { ...DEFAULTS };
}

export function isOpenAiKeyConfiguredFromEnv(): boolean {
  return !!process.env.OPENAI_API_KEY?.trim();
}

export function getOpenAiKeyFromEnv(): string | undefined {
  const v = process.env.OPENAI_API_KEY?.trim();
  return v || undefined;
}

/** 取得用於呼叫 OpenAI 的 key（不落 log、不回傳給前端）。優先序：環境變數 → secrets.json */
export async function resolveOpenAiApiKey(): Promise<string | undefined> {
  const env = getOpenAiKeyFromEnv();
  if (env) return env;
  const file = await readSecretsFile();
  const k = file.openaiApiKey?.trim();
  return k || undefined;
}
