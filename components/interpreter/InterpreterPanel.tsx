'use client';

import * as React from 'react';
import type { TranscriptEntry } from '@/lib/interpreter/types';
import { AgentStatusBadge } from '@/components/interpreter/AgentStatusBadge';
import { TranscriptList } from '@/components/interpreter/TranscriptList';

export function InterpreterPanel(props: {
  open: boolean;
  onClose: () => void;
  entries: TranscriptEntry[];
  onClearDisplay?: () => void;
}) {
  if (!props.open) return null;

  const hasEntries = props.entries.length > 0;

  return (
    <aside
      id="lk-interpreter-panel"
      className="lk-interpreter-panel"
      aria-label="AI 翻譯與逐字稿面板"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        height: '100%',
        width: 'min(360px, 100vw)',
        maxWidth: '100%',
        boxSizing: 'border-box',
        zIndex: 45,
        display: 'flex',
        flexDirection: 'column',
        background: 'rgba(17,24,39,0.96)',
        color: '#f9fafb',
        borderLeft: '1px solid rgba(255,255,255,0.12)',
        boxShadow: '-4px 0 24px rgba(0,0,0,0.35)',
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '12px 14px',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          flexShrink: 0,
        }}
      >
        <AgentStatusBadge />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {props.onClearDisplay && (
            <button
              type="button"
              className="lk-button lk-button-secondary"
              onClick={props.onClearDisplay}
              style={{ fontSize: 12, padding: '6px 10px' }}
            >
              清空顯示
            </button>
          )}
          <button
            type="button"
            className="lk-button lk-button-secondary"
            onClick={props.onClose}
            style={{ fontSize: 12, padding: '6px 10px' }}
          >
            關閉
          </button>
        </div>
      </header>
      <div style={{ padding: '12px 14px 8px', flexShrink: 0 }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>AI 翻譯／逐字稿</h2>
        <p style={{ margin: '8px 0 0', fontSize: 13, opacity: 0.9 }}>
          狀態：{hasEntries ? '本機預覽（假資料）' : '尚未啟用'}
        </p>
        <p style={{ margin: '6px 0 0', fontSize: 13, opacity: 0.85 }}>
          內容：{hasEntries ? '以下為假資料範例' : '目前尚無逐字稿'}
        </p>
        <p style={{ margin: '8px 0 0', fontSize: 12, opacity: 0.7, lineHeight: 1.45 }}>
          提示：下一階段會加入測試字幕事件
        </p>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <TranscriptList entries={props.entries} />
      </div>
    </aside>
  );
}
