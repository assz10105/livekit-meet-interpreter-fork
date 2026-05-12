'use client';

import type { TranscriptEntry } from '@/lib/interpreter/types';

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

/** 底部字幕：顯示最新一筆翻譯；無資料時顯示空狀態文案。 */
export function SubtitleBar(props: { latest?: TranscriptEntry | null }) {
  const latest = props.latest;
  if (!latest) {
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
        background: 'rgba(0,0,0,0.65)',
        color: '#f9fafb',
        fontSize: 13,
        lineHeight: 1.45,
        border: '1px solid rgba(255,255,255,0.14)',
      }}
    >
      <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 4 }}>
        {latest.speakerName} · {latest.sourceLanguage} → {latest.targetLanguage} · 延遲 {latest.latencyMs ?? '—'} ms ·{' '}
        {formatTime(latest.createdAt)}
      </div>
      <div style={{ fontWeight: 600 }}>{latest.translatedText}</div>
      <div style={{ marginTop: 4, opacity: 0.88, fontSize: 12 }}>{latest.sourceText}</div>
    </div>
  );
}
