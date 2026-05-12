'use client';

import type { InterpreterAgentWireStatus } from '@/lib/interpreter/messages';

function labelFor(status: InterpreterAgentWireStatus | 'disabled', detail?: string): string {
  const base: Record<InterpreterAgentWireStatus | 'disabled', string> = {
    disabled: 'AI 口譯員：未啟用',
    offline: 'AI 口譯員：離線',
    connecting: 'AI 口譯員：連線中',
    listening: 'AI 口譯員：聆聽中',
    translating: 'AI 口譯員：翻譯中',
    speaking: 'AI 口譯員：語音輸出中',
    error: 'AI 口譯員：發生錯誤',
  };
  const main = base[status] ?? base.offline;
  if (detail && status === 'error') return `${main}（${detail}）`;
  return main;
}

export function AgentStatusBadge(props: {
  status?: InterpreterAgentWireStatus | 'disabled';
  detail?: string;
}) {
  const status = props.status ?? 'disabled';
  const text = labelFor(status, props.detail);
  return (
    <div
      className="lk-interpreter-status-badge"
      title={props.detail}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        background: 'rgba(255,255,255,0.12)',
        border: '1px solid rgba(255,255,255,0.25)',
        color: '#f3f4f6',
        maxWidth: '100%',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      <span aria-hidden>●</span>
      <span>{text}</span>
    </div>
  );
}
