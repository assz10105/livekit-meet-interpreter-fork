'use client';

import * as React from 'react';

import {
  computeBackoffFactorDisplay,
  computeLastUpdatedLabel,
  computeNextInLabel,
  usePollingClock,
} from '@/hooks/pollingMeta';

export type PollingMetaRowProps = {
  fetchedAt: number;
  nextPollAt: number | null;
  enabled: boolean;
  consecutiveErrors: number;
  /** 例如 `agent-control`、`usage-polling`、`transcripts-polling` */
  testIdPrefix: string;
  className?: string;
};

/**
 * 共用輪詢狀態列：最後更新、下一次刷新、連續失敗。
 * 樣式沿用 Agent 控制面板的 meta 區塊 class，維持視覺一致。
 */
export function PollingMetaRow(props: PollingMetaRowProps) {
  const now = usePollingClock(1_000);
  const lastUpdatedLabel = computeLastUpdatedLabel(now, props.fetchedAt);
  const nextInLabel = computeNextInLabel(props.enabled, props.nextPollAt, now);
  const cn = ['lk-agent-control__meta', props.className].filter(Boolean).join(' ');

  return (
    <div className={cn} data-testid={`${props.testIdPrefix}-meta`}>
      <span title={props.fetchedAt > 0 ? new Date(props.fetchedAt).toLocaleString() : ''}>
        {lastUpdatedLabel}
      </span>
      <span aria-hidden>．</span>
      <span data-testid={`${props.testIdPrefix}-next-in`}>{nextInLabel}</span>
      {props.consecutiveErrors > 0 && (
        <span className="lk-agent-control__meta-warn" data-testid={`${props.testIdPrefix}-consecutive-errors`}>
          ．連續 {props.consecutiveErrors} 次失敗
        </span>
      )}
    </div>
  );
}

export type PollingAutoRefreshCheckboxProps = {
  enabled: boolean;
  setEnabled: (next: boolean) => void;
  effectiveIntervalMs: number | null;
  consecutiveErrors: number;
  disabled?: boolean;
  testIdPrefix: string;
};

/** 「自動刷新」勾選與間隔／退避提示（與 Agent 控制列一致）。 */
export function PollingAutoRefreshCheckbox(props: PollingAutoRefreshCheckboxProps) {
  const effective = props.effectiveIntervalMs ?? 15_000;
  const backoff = computeBackoffFactorDisplay(props.consecutiveErrors);

  return (
    <label className="lk-agent-control__autorefresh">
      <input
        type="checkbox"
        checked={props.enabled}
        onChange={(e) => props.setEnabled(e.target.checked)}
        disabled={props.disabled}
        aria-label="自動刷新"
      />
      <span>
        自動刷新
        {props.enabled && (
          <span
            className="lk-agent-control__autorefresh-hint"
            data-testid={`${props.testIdPrefix}-interval-hint`}
          >
            （每 {Math.round(effective / 1000)} 秒
            {backoff > 0 ? `．退避 x${backoff}` : ''}）
          </span>
        )}
      </span>
    </label>
  );
}
