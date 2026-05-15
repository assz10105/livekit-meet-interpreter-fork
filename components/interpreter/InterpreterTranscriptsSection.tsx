'use client';

import * as React from 'react';

import { PollingAutoRefreshCheckbox, PollingMetaRow } from '@/components/interpreter/PollingMetaRow';
import { useSafeMutation, useSafePolling } from '@/hooks/useSafeFetch';

type TranscriptsResponse = { files?: string[] };

const TRANSCRIPTS_POLL_INTERVAL_MS = 25_000;
const TRANSCRIPTS_POLL_BACKOFF_MAX_MS = 5 * 60_000;

export function InterpreterTranscriptsSection(props: { roomName: string; allowDelete?: boolean }) {
  const allowDelete = Boolean(props.allowDelete);
  const url = props.roomName
    ? `/api/interpreter/transcripts?roomName=${encodeURIComponent(props.roomName)}`
    : null;
  const remove = useSafeMutation();
  const state = useSafePolling<TranscriptsResponse>(url, {
    credentials: 'include',
    intervalMs: TRANSCRIPTS_POLL_INTERVAL_MS,
    backoff: { factor: 2, maxMs: TRANSCRIPTS_POLL_BACKOFF_MAX_MS },
    pauseWhile: remove.loading,
  });
  const files = state.data?.files ?? [];

  const onDownload = (basename: string, format: 'json' | 'csv' | 'markdown') => {
    if (typeof window === 'undefined') return;
    const u = new URL('/api/interpreter/transcripts/download', window.location.origin);
    u.searchParams.set('roomName', props.roomName);
    u.searchParams.set('basename', basename);
    u.searchParams.set('format', format);
    window.open(u.toString(), '_blank', 'noopener,noreferrer');
  };

  const onRemove = async (basename: string) => {
    const ok = await remove.run(
      async (signal) => {
        const u = new URL('/api/interpreter/transcripts/download', window.location.origin);
        u.searchParams.set('roomName', props.roomName);
        u.searchParams.set('basename', basename);
        const res = await fetch(u.toString(), { method: 'DELETE', signal });
        if (!res.ok) throw new Error('刪除逐字稿檔案失敗');
        return res;
      },
      { successMessage: '已刪除 1 個檔案' },
    );
    if (ok) await state.refresh();
  };

  if (!props.roomName) return null;

  const transcriptsPollInterval = state.effectiveIntervalMs ?? TRANSCRIPTS_POLL_INTERVAL_MS;

  return (
    <section className="lk-panel-section">
      <div className="lk-panel-section__title">
        伺服器逐字稿（JSONL）
        <button
          type="button"
          className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
          onClick={() => void state.refresh()}
          disabled={state.loading}
        >
          {state.loading ? '更新中…' : '重新整理清單'}
        </button>
      </div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 10,
          marginTop: 6,
          justifyContent: 'flex-end',
        }}
      >
        <PollingAutoRefreshCheckbox
          testIdPrefix="transcripts-polling"
          enabled={state.enabled}
          setEnabled={state.setEnabled}
          effectiveIntervalMs={transcriptsPollInterval}
          consecutiveErrors={state.consecutiveErrors}
          disabled={remove.loading}
        />
      </div>
      <PollingMetaRow
        testIdPrefix="transcripts-polling"
        fetchedAt={state.fetchedAt}
        nextPollAt={state.nextPollAt}
        enabled={state.enabled}
        consecutiveErrors={state.consecutiveErrors}
      />
      {state.error && <div className="lk-panel-banner lk-panel-banner--error">{state.error}</div>}
      {!allowDelete && (
        <div className="lk-panel-banner lk-panel-banner--info">刪除伺服器逐字稿檔案僅限房主。</div>
      )}
      {remove.error && <div className="lk-panel-banner lk-panel-banner--error">{remove.error}</div>}
      {remove.info && <div className="lk-panel-banner lk-panel-banner--ok">{remove.info}</div>}
      {files.length === 0 ? (
        <div className="lk-panel-section__subtitle">{state.loading ? '載入中…' : '尚無伺服器逐字稿檔案。'}</div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {files.map((f) => (
            <li
              key={f}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(15, 23, 42, 0.65)',
                border: '1px solid rgba(148, 163, 184, 0.18)',
              }}
            >
              <div style={{ wordBreak: 'break-all', fontSize: 12, marginBottom: 6 }}>{f}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
                  onClick={() => onDownload(f, 'json')}
                >
                  JSON
                </button>
                <button
                  type="button"
                  className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
                  onClick={() => onDownload(f, 'csv')}
                >
                  CSV
                </button>
                <button
                  type="button"
                  className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
                  onClick={() => onDownload(f, 'markdown')}
                >
                  Markdown
                </button>
                <button
                  type="button"
                  className="lk-3d-button lk-3d-button--danger lk-3d-button--small"
                  onClick={() => void onRemove(f)}
                  disabled={remove.loading || !allowDelete}
                >
                  {remove.loading ? '刪除中…' : '刪除'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
