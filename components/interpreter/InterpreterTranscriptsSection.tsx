'use client';

import * as React from 'react';

export function InterpreterTranscriptsSection(props: { roomName: string }) {
  const [files, setFiles] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/interpreter/transcripts?roomName=${encodeURIComponent(props.roomName)}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { files?: string[] };
      setFiles(Array.isArray(data.files) ? data.files : []);
    } catch {
      setError('無法載入伺服器逐字稿清單');
    }
  }, [props.roomName]);

  React.useEffect(() => {
    if (props.roomName) void load();
  }, [load, props.roomName]);

  const download = (basename: string, format: 'json' | 'csv' | 'markdown') => {
    const u = new URL('/api/interpreter/transcripts/download', window.location.origin);
    u.searchParams.set('roomName', props.roomName);
    u.searchParams.set('basename', basename);
    u.searchParams.set('format', format);
    window.open(u.toString(), '_blank', 'noopener,noreferrer');
  };

  const remove = async (basename: string) => {
    setError(null);
    const u = new URL('/api/interpreter/transcripts/download', window.location.origin);
    u.searchParams.set('roomName', props.roomName);
    u.searchParams.set('basename', basename);
    const res = await fetch(u.toString(), { method: 'DELETE' });
    if (!res.ok) setError('刪除逐字稿檔案失敗');
    else await load();
  };

  if (!props.roomName) {
    return null;
  }

  return (
    <div style={{ padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,0.1)', fontSize: 12 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>伺服器逐字稿（JSONL）</div>
      {error && (
        <div role="alert" style={{ color: '#fecaca', marginBottom: 6 }}>
          {error}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <button type="button" className="lk-button lk-button-secondary" onClick={() => void load()} style={{ fontSize: 12 }}>
          重新載入清單
        </button>
      </div>
      {files.length === 0 ? (
        <div style={{ opacity: 0.8 }}>尚無伺服器逐字稿檔案。</div>
      ) : (
        <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 120, overflow: 'auto' }}>
          {files.map((f) => (
            <li key={f} style={{ marginBottom: 6 }}>
              <span style={{ wordBreak: 'break-all' }}>{f}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                <button type="button" className="lk-button lk-button-secondary" style={{ fontSize: 11 }} onClick={() => download(f, 'json')}>
                  JSON
                </button>
                <button type="button" className="lk-button lk-button-secondary" style={{ fontSize: 11 }} onClick={() => download(f, 'csv')}>
                  CSV
                </button>
                <button type="button" className="lk-button lk-button-secondary" style={{ fontSize: 11 }} onClick={() => download(f, 'markdown')}>
                  Markdown
                </button>
                <button type="button" className="lk-button lk-button-secondary" style={{ fontSize: 11 }} onClick={() => void remove(f)}>
                  刪除檔案
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
