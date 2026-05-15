'use client';

import * as React from 'react';

/** 相對於「上次成功更新」的顯示字串（用於 API 輪詢 meta）。 */
export function formatRelativeUpdated(diffMs: number): string {
  if (diffMs < 0) return '剛剛';
  const sec = Math.round(diffMs / 1000);
  if (sec < 5) return '剛剛更新';
  if (sec < 60) return `${sec} 秒前更新`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} 分鐘前更新`;
  const hr = Math.round(min / 60);
  return `${hr} 小時前更新`;
}

export function usePollingClock(periodMs: number): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const id = window.setInterval(() => setNow(Date.now()), periodMs);
    return () => window.clearInterval(id);
  }, [periodMs]);
  return now;
}

export function computeBackoffFactorDisplay(consecutiveErrors: number): number {
  return consecutiveErrors > 0 ? 2 ** Math.min(consecutiveErrors, 8) : 0;
}

export function computeLastUpdatedLabel(now: number, fetchedAt: number): string {
  return fetchedAt > 0 ? formatRelativeUpdated(now - fetchedAt) : '尚未更新';
}

export function computeNextInLabel(
  enabled: boolean,
  nextPollAt: number | null,
  now: number,
): string {
  if (!enabled || nextPollAt == null) return '自動刷新已關閉';
  const nextInSec = Math.max(0, Math.ceil((nextPollAt - now) / 1000));
  return `下一次：${nextInSec} 秒`;
}
