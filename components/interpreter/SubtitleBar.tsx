'use client';

import * as React from 'react';
import type { TranscriptEntry } from '@/lib/interpreter/types';
import {
  type AgentDisplayStatus,
  getAgentTone,
} from '@/components/interpreter/AgentStatusBadge';
import { useNowEverySecond } from '@/hooks/useNowEverySecond';

function formatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('zh-TW', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function formatRelativeFromNow(now: number, then: number | undefined): string {
  if (!then) return '尚未收到';
  const diff = Math.max(0, now - then);
  const sec = Math.round(diff / 1000);
  if (sec < 5) return '剛剛';
  if (sec < 60) return `${sec} 秒前`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} 分鐘前`;
  const hr = Math.round(min / 60);
  return `${hr} 小時前`;
}

const AGENT_SHORT_LABEL: Record<AgentDisplayStatus, string> = {
  disabled: '未啟用',
  offline: '離線',
  connecting: '連線中',
  listening: '聆聽中',
  translating: '翻譯中',
  speaking: '語音輸出中',
  error: '異常',
};

const PULSING_STATUSES = new Set<AgentDisplayStatus>([
  'connecting',
  'listening',
  'translating',
  'speaking',
]);

/** 底部字幕：顯示最新一筆翻譯；無資料時顯示 Agent 健康度膠囊。 */
export function SubtitleBar(props: {
  latest?: TranscriptEntry | null;
  mode?: 'compact' | 'full';
  agentWireStatus?: AgentDisplayStatus;
  agentLastSeenAt?: number;
  agentStatusDetail?: string;
}) {
  const latest = props.latest;
  const mode = props.mode ?? 'compact';
  const now = useNowEverySecond();

  if (!latest) {
    const status: AgentDisplayStatus = props.agentWireStatus ?? 'disabled';
    const tone = getAgentTone(status);
    const label = AGENT_SHORT_LABEL[status];
    const isPulsing = PULSING_STATUSES.has(status);
    const showLastSeen = props.agentLastSeenAt != null;
    const lastSeenLabel = showLastSeen
      ? `最後訊號 ${formatRelativeFromNow(now, props.agentLastSeenAt)}`
      : '';

    return (
      <div
        role="status"
        aria-live="polite"
        className={`lk-interpreter-subtitle-bar lk-interpreter-subtitle-bar--idle lk-interpreter-subtitle-bar--tone-${tone}`}
        title={props.agentStatusDetail || `Translator Agent · ${label}`}
      >
        <span
          className={`lk-interpreter-subtitle-bar__idle-dot${
            isPulsing ? ' lk-interpreter-subtitle-bar__idle-dot--pulse' : ''
          }`}
          aria-hidden
        />
        <span className="lk-interpreter-subtitle-bar__idle-eyebrow">Translator Agent</span>
        <span className="lk-interpreter-subtitle-bar__idle-text">{label}</span>
        {showLastSeen && (
          <span className="lk-interpreter-subtitle-bar__idle-meta">· {lastSeenLabel}</span>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="lk-interpreter-subtitle-bar"
      style={{ fontSize: mode === 'compact' ? 13 : 15 }}
    >
      <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 4 }}>
        {latest.speakerName} · {latest.sourceLanguage} → {latest.targetLanguage} · 延遲{' '}
        {latest.latencyMs ?? '—'} ms · {formatTime(latest.createdAt)}
      </div>
      <div style={{ fontWeight: 600 }}>{latest.translatedText}</div>
      {mode === 'full' && (
        <div style={{ marginTop: 4, opacity: 0.85, fontSize: 12 }}>{latest.sourceText}</div>
      )}
    </div>
  );
}
