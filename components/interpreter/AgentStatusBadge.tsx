'use client';

import * as React from 'react';

/** 階段 9A：空狀態徽章；後續由 data channel / Agent 狀態驅動。 */
export function AgentStatusBadge() {
  return (
    <div
      className="lk-interpreter-status-badge"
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
      }}
    >
      <span aria-hidden>●</span>
      <span>AI 口譯員：未啟用</span>
    </div>
  );
}
