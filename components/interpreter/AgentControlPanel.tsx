'use client';

import * as React from 'react';

import { PollingAutoRefreshCheckbox, PollingMetaRow } from '@/components/interpreter/PollingMetaRow';
import { useSafeMutation, useSafePolling } from '@/hooks/useSafeFetch';

type Action = 'start' | 'stop' | 'restart' | 'status';

type RuntimeKind = 'windows-local' | 'linux-compose' | 'unsupported';

type AgentRuntimeInfo = {
  kind: RuntimeKind;
  detail: string;
};

type AgentControlResult = {
  action: Action;
  runtime: AgentRuntimeInfo;
  ok: boolean;
  running: boolean;
  pid?: number;
  message: string;
  logTail: string;
};

const RUNTIME_LABEL: Record<RuntimeKind, string> = {
  'windows-local': '本機 Windows',
  'linux-compose': 'Linux Docker',
  unsupported: '不支援',
};

const POLL_INTERVAL_RUNNING_MS = 5_000;
const POLL_INTERVAL_IDLE_MS = 15_000;
const POLL_INTERVAL_UNSUPPORTED_MS = 60_000;
const POLL_BACKOFF_MAX_MS = 5 * 60_000;

function postAction(action: Action, signal: AbortSignal): Promise<AgentControlResult> {
  return fetch('/api/interpreter/agent', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
    signal,
  }).then(async (res) => {
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`HTTP ${res.status} ${text.slice(0, 200)}`);
    }
    if (!res.ok) {
      const err = (data as { error?: string } | null)?.error || `HTTP ${res.status}`;
      throw new Error(err);
    }
    return data as AgentControlResult;
  });
}

export function AgentControlPanel(props: { onAfterAction?: () => void }) {
  const mutation = useSafeMutation();
  const [lastResult, setLastResult] = React.useState<AgentControlResult | null>(null);
  const [logOpen, setLogOpen] = React.useState(false);
  const mutationLoading = mutation.loading;

  const intervalFn = React.useCallback((data: AgentControlResult | null) => {
    if (!data) return POLL_INTERVAL_IDLE_MS;
    if (data.runtime.kind === 'unsupported') return POLL_INTERVAL_UNSUPPORTED_MS;
    return data.running ? POLL_INTERVAL_RUNNING_MS : POLL_INTERVAL_IDLE_MS;
  }, []);

  const poll = useSafePolling<AgentControlResult>('/api/interpreter/agent', {
    credentials: 'include',
    timeoutMs: 12_000,
    intervalMs: intervalFn,
    backoff: { factor: 2, maxMs: POLL_BACKOFF_MAX_MS },
    pauseWhile: mutationLoading,
  });

  const data = lastResult ?? poll.data;
  const runtime = data?.runtime ?? null;
  const running = data?.running ?? false;

  const trigger = React.useCallback(
    async (action: Action) => {
      const result = await mutation.run(
        async (signal) => postAction(action, signal),
        {
          timeoutMs: action === 'status' ? 15_000 : 75_000,
          successMessage:
            action === 'start'
              ? '已嘗試啟動，請等待 Agent 連線'
              : action === 'stop'
                ? '已嘗試停止 Agent'
                : action === 'restart'
                  ? '已嘗試重啟 Agent'
                  : undefined,
        },
      );
      if (result) {
        setLastResult(result);
        if (action !== 'status') {
          setTimeout(() => {
            setLastResult(null);
            void poll.refresh();
            props.onAfterAction?.();
          }, 800);
        }
      }
    },
    [mutation, poll, props],
  );

  const disabled = mutation.loading || poll.loading || runtime?.kind === 'unsupported';
  const effectiveInterval = poll.effectiveIntervalMs ?? POLL_INTERVAL_IDLE_MS;

  return (
    <div className="lk-agent-control" data-testid="agent-control-panel">
      <div className="lk-agent-control__header">
        <span className="lk-agent-control__title">Agent 控制（房主限定）</span>
        <span
          className={`lk-agent-control__pill lk-agent-control__pill--${
            runtime?.kind === 'unsupported' ? 'warn' : running ? 'ok' : 'idle'
          }`}
          title={runtime?.detail ?? ''}
        >
          {runtime ? RUNTIME_LABEL[runtime.kind] : '偵測中…'}
          {running ? '・執行中' : runtime?.kind === 'unsupported' ? '' : '・未執行'}
          {data?.pid ? `・PID ${data.pid}` : ''}
        </span>
      </div>

      <div className="lk-agent-control__buttons">
        <button
          type="button"
          className="lk-3d-button lk-3d-button--success lk-3d-button--small"
          onClick={() => void trigger('start')}
          disabled={disabled || running}
        >
          {mutation.loading ? '處理中…' : '啟動 Agent'}
        </button>
        <button
          type="button"
          className="lk-3d-button lk-3d-button--danger lk-3d-button--small"
          onClick={() => void trigger('stop')}
          disabled={disabled || !running}
        >
          停止
        </button>
        <button
          type="button"
          className="lk-3d-button lk-3d-button--warn lk-3d-button--small"
          onClick={() => void trigger('restart')}
          disabled={disabled}
        >
          重啟
        </button>
        <button
          type="button"
          className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
          onClick={() => {
            setLastResult(null);
            void poll.refresh();
          }}
          disabled={mutation.loading}
        >
          {poll.loading ? '檢查中…' : '重新檢查'}
        </button>
        <PollingAutoRefreshCheckbox
          testIdPrefix="agent-control"
          enabled={poll.enabled}
          setEnabled={poll.setEnabled}
          effectiveIntervalMs={effectiveInterval}
          consecutiveErrors={poll.consecutiveErrors}
          disabled={mutation.loading}
        />
      </div>

      <PollingMetaRow
        testIdPrefix="agent-control"
        fetchedAt={poll.fetchedAt}
        nextPollAt={poll.nextPollAt}
        enabled={poll.enabled}
        consecutiveErrors={poll.consecutiveErrors}
      />

      {(mutation.error || poll.error) && (
        <div className="lk-agent-control__error">{mutation.error || poll.error}</div>
      )}

      {runtime?.kind === 'unsupported' && (
        <div className="lk-agent-control__warn">{runtime.detail}</div>
      )}

      {data && (
        <div className="lk-agent-control__log">
          <button
            type="button"
            className="lk-agent-control__log-toggle"
            onClick={() => setLogOpen((v) => !v)}
          >
            {logOpen ? '收合 log 摘要' : '展開 log 摘要'}（最後動作：{data.action}）
          </button>
          {logOpen && (
            <pre className="lk-agent-control__log-body">{data.message || '(無輸出)'}</pre>
          )}
        </div>
      )}
    </div>
  );
}
