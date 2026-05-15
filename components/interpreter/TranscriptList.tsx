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

export function TranscriptList(props: { entries: TranscriptEntry[] }) {
  if (props.entries.length === 0) {
    return (
      <div className="lk-interpreter-transcript-empty">
        尚無逐字稿
        <div style={{ marginTop: 6, fontSize: 12 }}>
          開始說話後，AI 口譯員會在此列出最終翻譯結果。
        </div>
      </div>
    );
  }

  return (
    <ul className="lk-interpreter-transcript-list">
      {props.entries.map((e) => (
        <li className="lk-interpreter-transcript-item" key={e.id}>
          <div className="lk-interpreter-transcript-meta">
            <span style={{ fontWeight: 700, color: '#f1f5f9' }}>{e.speakerName}</span>
            <span>
              {e.sourceLanguage} → {e.targetLanguage}
            </span>
            <span>延遲 {e.latencyMs ?? '—'} ms</span>
            <span>{formatTime(e.createdAt)}</span>
          </div>
          <div className="lk-interpreter-transcript-source">{e.sourceText}</div>
          <div className="lk-interpreter-transcript-translated">{e.translatedText}</div>
        </li>
      ))}
    </ul>
  );
}
