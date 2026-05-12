'use client';

import * as React from 'react';
import type { TranscriptEntry } from '@/lib/interpreter/types';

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
            padding: '10px 12px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            fontSize: 13,
            color: '#f3f4f6',
          }}
        >
          <div style={{ fontWeight: 600 }}>{e.speakerName}</div>
          <div style={{ marginTop: 4, opacity: 0.9 }}>{e.sourceText}</div>
          <div style={{ marginTop: 4, opacity: 0.85 }}>{e.translatedText}</div>
        </li>
      ))}
    </ul>
  );
}
