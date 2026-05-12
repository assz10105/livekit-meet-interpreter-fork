'use client';

import * as React from 'react';
import type { TranscriptEntry } from '@/lib/interpreter/types';
import type { InterpreterAgentWireStatus } from '@/lib/interpreter/messages';
import { AgentStatusBadge } from '@/components/interpreter/AgentStatusBadge';
import { InterpreterSettingsForm } from '@/components/interpreter/InterpreterSettingsForm';
import { InterpreterTranscriptsSection } from '@/components/interpreter/InterpreterTranscriptsSection';
import { InterpreterUsageAndGlossary } from '@/components/interpreter/InterpreterUsageAndGlossary';
import { TranscriptList } from '@/components/interpreter/TranscriptList';

export function InterpreterPanel(props: {
  open: boolean;
  onClose: () => void;
  entries: TranscriptEntry[];
  onClearDisplay?: () => void;
  agentWireStatus?: InterpreterAgentWireStatus;
  agentStatusDetail?: string;
  hasPartial?: boolean;
  onDevSendFinal?: () => void | Promise<void>;
  onDevSendAgentStatus?: () => void | Promise<void>;
  /** LiveKit 房名，用於伺服器逐字稿 API */
  roomName?: string;
  partialLatencyMs?: number;
}) {
  const [showSettings, setShowSettings] = React.useState(false);
  const [playbackMode, setPlaybackMode] = React.useState<'original' | 'subtitles' | 'translated'>('subtitles');

  React.useEffect(() => {
    try {
      const v = window.localStorage.getItem('lk-interpreter-playback-mode');
      if (v === 'original' || v === 'subtitles' || v === 'translated') setPlaybackMode(v);
    } catch {
      /* ignore */
    }
  }, []);

  const setMode = (m: 'original' | 'subtitles' | 'translated') => {
    setPlaybackMode(m);
    try {
      window.localStorage.setItem('lk-interpreter-playback-mode', m);
    } catch {
      /* ignore */
    }
  };

  if (!props.open) return null;

  const hasEntries = props.entries.length > 0;
  const hasPartial = !!props.hasPartial;
  const live = hasEntries || hasPartial;
  const isDev = process.env.NODE_ENV === 'development';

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
        <AgentStatusBadge status={props.agentWireStatus} detail={props.agentStatusDetail} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <button
            type="button"
            className="lk-button lk-button-secondary"
            onClick={() => setShowSettings((v) => !v)}
            style={{ fontSize: 12, padding: '6px 10px' }}
          >
            {showSettings ? '關閉設定' : '設定'}
          </button>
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
          狀態：{live ? '已接收字幕事件' : '尚未啟用'}
        </p>
        <p style={{ margin: '6px 0 0', fontSize: 13, opacity: 0.85 }}>
          內容：{hasEntries ? '逐字稿列表' : '目前尚無逐字稿'}
        </p>
        <p style={{ margin: '8px 0 0', fontSize: 12, opacity: 0.7, lineHeight: 1.45 }}>
          {isDev
            ? '開發模式：可用下方按鈕發送測試訊息到 interpreter data channel。'
            : '提示：Translator Agent 需在本機執行並設定 OpenAI key。'}
        </p>
        <div style={{ marginTop: 10, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontWeight: 600 }}>聆聽模式（本機偏好）</span>
            <select
              className="lk-button lk-button-secondary"
              value={playbackMode}
              onChange={(e) => setMode(e.target.value as 'original' | 'subtitles' | 'translated')}
              style={{ fontSize: 12, padding: 6 }}
            >
              <option value="original">原音為主</option>
              <option value="subtitles">字幕為主</option>
              <option value="translated">翻譯語音（若 Agent 有發布）</option>
            </select>
          </label>
          {playbackMode === 'translated' && (
            <div style={{ color: '#fde68a', lineHeight: 1.45 }}>
              翻譯語音可能與原音重疊造成回音；建議使用耳機並降低原音音量。
            </div>
          )}
          {typeof props.partialLatencyMs === 'number' && props.partialLatencyMs > 4000 && (
            <div style={{ color: '#fecaca', lineHeight: 1.45 }}>目前延遲偏高（{props.partialLatencyMs} ms），口譯體感可能落後。</div>
          )}
        </div>
      </div>
      {showSettings && (
        <div
          style={{
            flexShrink: 0,
            maxHeight: '45vh',
            overflow: 'auto',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            background: 'rgba(0,0,0,0.25)',
          }}
        >
          <InterpreterSettingsForm />
          <InterpreterUsageAndGlossary />
        </div>
      )}
      {props.roomName ? <InterpreterTranscriptsSection roomName={props.roomName} /> : null}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <TranscriptList entries={props.entries} />
      </div>
      {isDev && (props.onDevSendFinal || props.onDevSendAgentStatus) && (
        <footer
          style={{
            flexShrink: 0,
            padding: '12px 14px',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {props.onDevSendFinal && (
            <button
              type="button"
              className="lk-button"
              onClick={() => void props.onDevSendFinal?.()}
              style={{ fontSize: 12, padding: '8px 10px' }}
            >
              發送測試字幕
            </button>
          )}
          {props.onDevSendAgentStatus && (
            <button
              type="button"
              className="lk-button"
              onClick={() => void props.onDevSendAgentStatus?.()}
              style={{ fontSize: 12, padding: '8px 10px' }}
            >
              發送 AI 狀態測試
            </button>
          )}
        </footer>
      )}
    </aside>
  );
}
