import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  addActiveAudioSeconds,
  computeUsagePublic,
  getDayKey,
  getMonthKey,
  readUsageState,
  resetUsage,
  writeUsageState,
} from '@/lib/server/interpreterUsageStore';

const prevEnv: Record<string, string | undefined> = {};

function setEnv(key: string, value: string) {
  if (!(key in prevEnv)) prevEnv[key] = process.env[key];
  process.env[key] = value;
}

function restoreEnv() {
  for (const [key, value] of Object.entries(prevEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    delete prevEnv[key];
  }
}

describe('interpreterUsageStore', () => {
  let tmpLab: string;

  beforeEach(() => {
    tmpLab = mkdtempSync(path.join(tmpdir(), 'usage-store-'));
    setEnv('LIVEKIT_INTERPRETER_LAB_ROOT', tmpLab);
    setEnv('INTERPRETER_USAGE_TZ', 'Asia/Taipei');
  });

  afterEach(() => {
    restoreEnv();
    try {
      rmSync(tmpLab, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  });

  it('getDayKey/getMonthKey 以指定時區切日（Asia/Taipei 凌晨 02:00 仍屬於同日）', () => {
    // UTC 5/15 18:00 = Taipei 5/16 02:00
    const taipei2am = new Date('2026-05-15T18:00:00Z');
    expect(getDayKey(taipei2am, 'Asia/Taipei')).toBe('2026-05-16');
    expect(getMonthKey(taipei2am, 'Asia/Taipei')).toBe('2026-05');
    // UTC 5/15 18:00 在 UTC 仍是 5/15
    expect(getDayKey(taipei2am, 'UTC')).toBe('2026-05-15');
  });

  it('addActiveAudioSeconds 會累加並寫 lastIngestAt 與 ingest JSONL', async () => {
    const now = new Date('2026-05-16T01:00:00Z');
    await addActiveAudioSeconds(60, { source: 'unit-test', now });
    const state = await readUsageState(now);
    expect(state.activeAudioSecondsDay).toBe(60);
    expect(state.activeAudioSecondsMonth).toBe(60);
    expect(state.lastIngestAt).toBe(now.toISOString());

    const dayKey = getDayKey(now);
    const logFile = path.join(tmpLab, 'data', 'usage', `interpreter-usage-ingest-${dayKey}.jsonl`);
    const lines = readFileSync(logFile, 'utf-8').trim().split('\n');
    expect(lines.length).toBe(1);
    const entry = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(entry.seconds).toBe(60);
    expect(entry.source).toBe('unit-test');
    expect(entry.activeAudioSecondsDay).toBe(60);
  });

  it('跨日後 readUsageState 會把 day 重置並寫回檔', async () => {
    // 先寫一個「昨天」狀態
    const yesterday = '2026-05-15';
    await writeUsageState({
      version: 1,
      dayKey: yesterday,
      monthKey: '2026-05',
      activeAudioSecondsDay: 600,
      activeAudioSecondsMonth: 1200,
      paused: false,
      lastIngestAt: '2026-05-15T10:00:00Z',
      lastUpdated: '2026-05-15T10:00:00Z',
    });
    const now = new Date('2026-05-16T01:00:00Z'); // Taipei 5/16 09:00
    const state = await readUsageState(now);
    expect(state.dayKey).toBe('2026-05-16');
    expect(state.activeAudioSecondsDay).toBe(0);
    expect(state.activeAudioSecondsMonth).toBe(1200);

    // 重新讀檔確認已寫回
    const persisted = JSON.parse(
      readFileSync(path.join(tmpLab, 'data', 'usage', 'interpreter-usage.json'), 'utf-8'),
    ) as { activeAudioSecondsDay: number; dayKey: string };
    expect(persisted.dayKey).toBe('2026-05-16');
    expect(persisted.activeAudioSecondsDay).toBe(0);
  });

  it('resetUsage 預設清空 lastIngestAt；keepIngestStamp 可保留', async () => {
    const now = new Date('2026-05-16T01:00:00Z');
    await addActiveAudioSeconds(120, { source: 'unit-test', now });
    const reset = await resetUsage({ now: new Date('2026-05-16T02:00:00Z') });
    expect(reset.activeAudioSecondsDay).toBe(0);
    expect(reset.activeAudioSecondsMonth).toBe(0);
    expect(reset.lastIngestAt).toBeNull();

    await addActiveAudioSeconds(30, { source: 'unit-test', now });
    const kept = await resetUsage({ keepIngestStamp: true, now: new Date('2026-05-16T03:00:00Z') });
    expect(kept.lastIngestAt).toBe(now.toISOString());
  });

  it('computeUsagePublic 回傳 lastIngestAt 與 sourceTimezone', async () => {
    const now = new Date('2026-05-16T01:00:00Z');
    await addActiveAudioSeconds(180, { source: 'unit-test', now });
    const pub = await computeUsagePublic({ now });
    expect(pub.lastIngestAt).toBe(now.toISOString());
    expect(pub.sourceTimezone).toBe('Asia/Taipei');
    expect(pub.dayMinutes).toBe(3);
  });
});
