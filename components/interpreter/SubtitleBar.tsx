'use client';

import * as React from 'react';

/** 底部字幕列（空狀態）；後續接 partial/final transcript。 */
export function SubtitleBar() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="lk-interpreter-subtitle-bar"
      style={{
        flexShrink: 0,
        padding: '8px 12px',
        margin: '0 8px 8px',
        borderRadius: 8,
        background: 'rgba(0,0,0,0.55)',
        color: '#f9fafb',
        fontSize: 13,
        lineHeight: 1.45,
        border: '1px solid rgba(255,255,255,0.12)',
      }}
    >
      <div style={{ fontWeight: 600 }}>即時字幕尚未啟用</div>
      <div style={{ opacity: 0.85, marginTop: 2 }}>等待 AI 口譯員連線</div>
    </div>
  );
}
