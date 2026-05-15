import { describe, expect, it } from 'vitest';

import {
  computeBackoffFactorDisplay,
  computeLastUpdatedLabel,
  computeNextInLabel,
  formatRelativeUpdated,
} from '@/hooks/pollingMeta';

describe('pollingMeta format helpers', () => {
  it('formatRelativeUpdated：5 秒以上顯示秒數', () => {
    expect(formatRelativeUpdated(6000)).toBe('6 秒前更新');
    expect(formatRelativeUpdated(2000)).toBe('剛剛更新');
  });

  it('computeLastUpdatedLabel：尚未成功過', () => {
    expect(computeLastUpdatedLabel(10_000, 0)).toBe('尚未更新');
  });

  it('computeNextInLabel：關閉自動刷新', () => {
    expect(computeNextInLabel(false, 12_000, 10_000)).toBe('自動刷新已關閉');
    expect(computeNextInLabel(true, null, 10_000)).toBe('自動刷新已關閉');
  });

  it('computeNextInLabel：啟用時顯示倒數秒數', () => {
    expect(computeNextInLabel(true, 12_000, 10_000)).toBe('下一次：2 秒');
  });

  it('computeBackoffFactorDisplay', () => {
    expect(computeBackoffFactorDisplay(0)).toBe(0);
    expect(computeBackoffFactorDisplay(1)).toBe(2);
    expect(computeBackoffFactorDisplay(3)).toBe(8);
    expect(computeBackoffFactorDisplay(20)).toBe(256);
  });
});
