'use client';

import type { InterpreterAgentWireStatus } from '@/lib/interpreter/messages';

export type AgentDisplayStatus = InterpreterAgentWireStatus | 'disabled';

const STATUS_LABEL: Record<AgentDisplayStatus, string> = {
  disabled: 'AI 口譯員：未啟用',
  offline: 'AI 口譯員：離線',
  connecting: 'AI 口譯員：連線中',
  listening: 'AI 口譯員：聆聽中',
  translating: 'AI 口譯員：翻譯中',
  speaking: 'AI 口譯員：語音輸出中',
  error: 'AI 口譯員：發生錯誤',
};

const STATUS_TONE: Record<AgentDisplayStatus, 'ok' | 'warn' | 'error' | 'info'> = {
  disabled: 'warn',
  offline: 'warn',
  connecting: 'info',
  listening: 'ok',
  translating: 'ok',
  speaking: 'ok',
  error: 'error',
};

export function getAgentDisplayLabel(status?: AgentDisplayStatus, detail?: string): string {
  const key = status ?? 'disabled';
  const main = STATUS_LABEL[key];
  if (detail && (key === 'error' || key === 'offline' || key === 'connecting')) {
    return `${main}（${detail}）`;
  }
  return main;
}

export function getAgentTone(status?: AgentDisplayStatus): 'ok' | 'warn' | 'error' | 'info' {
  return STATUS_TONE[status ?? 'disabled'];
}

const TONE_COLORS: Record<'ok' | 'warn' | 'error' | 'info', { dot: string; bg: string; border: string; text: string }> = {
  ok: {
    dot: '#22c55e',
    bg: 'rgba(20, 83, 45, 0.45)',
    border: 'rgba(74, 222, 128, 0.7)',
    text: '#bbf7d0',
  },
  warn: {
    dot: '#facc15',
    bg: 'rgba(120, 53, 15, 0.42)',
    border: 'rgba(250, 204, 21, 0.7)',
    text: '#fde68a',
  },
  error: {
    dot: '#f87171',
    bg: 'rgba(127, 29, 29, 0.45)',
    border: 'rgba(248, 113, 113, 0.75)',
    text: '#fecaca',
  },
  info: {
    dot: '#60a5fa',
    bg: 'rgba(30, 64, 175, 0.42)',
    border: 'rgba(96, 165, 250, 0.7)',
    text: '#dbeafe',
  },
};

export function AgentStatusBadge(props: {
  status?: AgentDisplayStatus;
  detail?: string;
  compact?: boolean;
}) {
  const status = props.status ?? 'disabled';
  const tone = getAgentTone(status);
  const colors = TONE_COLORS[tone];
  const text = getAgentDisplayLabel(status, props.detail);
  return (
    <div
      className="lk-interpreter-status-badge"
      title={props.detail}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: props.compact ? '4px 10px' : '6px 12px',
        borderRadius: 999,
        fontSize: props.compact ? 12 : 13,
        fontWeight: 600,
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        color: colors.text,
        maxWidth: '100%',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        boxShadow: '0 1px 0 rgba(255,255,255,0.06) inset',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 8,
          height: 8,
          borderRadius: 999,
          background: colors.dot,
          boxShadow: `0 0 10px ${colors.dot}`,
          flexShrink: 0,
        }}
      />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>
    </div>
  );
}
