'use client';

import type { TranscriptEntry } from '@/lib/interpreter/types';

function formatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('zh-TW', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function TranscriptList(props: { entries: TranscriptEntry[] }) {
  if (props.entries.length === 0) {
    return (
      <div
        className="lk-interpreter-transcript-empty"
        style={{
          padding: '16px 12px',
          textAlign: 'center',
          color: 'rgba(255,255,255,0.72)',
          fontSize: 14,
          lineHeight: 1.5,
        }}
      >
        尚無逐字稿
      </div>
    );
  }

  return (
    <ul className="lk-interpreter-transcript-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {props.entries.map((e) => (
        <li
          key={e.id}
          style={{
            padding: '12px 14px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            fontSize: 13,
            color: '#f3f4f6',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700 }}>{e.speakerName}</span>
            <span style={{ fontSize: 11, opacity: 0.75 }}>
              {e.sourceLanguage} → {e.targetLanguage} · 延遲 {e.latencyMs ?? '—'} ms · {formatTime(e.createdAt)}
            </span>
          </div>
          <div style={{ marginTop: 8, opacity: 0.92 }}>{e.sourceText}</div>
          <div style={{ marginTop: 6, fontWeight: 600, color: '#e5e7eb' }}>{e.translatedText}</div>
        </li>
      ))}
    </ul>
  );
}
