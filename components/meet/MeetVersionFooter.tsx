'use client';

import * as React from 'react';

type VersionPayload = {
  label?: string | null;
  expoVersion?: string | null;
  androidVersionCode?: number | null;
  nextBuildId?: string | null;
  commitSha?: string | null;
};

export function MeetVersionFooter(props: { className?: string; style?: React.CSSProperties }) {
  const [v, setV] = React.useState<VersionPayload | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/meta/version', { credentials: 'include' });
        const j = (await res.json()) as VersionPayload;
        if (!cancelled) setV(j);
      } catch {
        if (!cancelled) setV(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const shortSha = v?.commitSha ? v.commitSha.slice(0, 7) : '';
  const line =
    v?.expoVersion && v.androidVersionCode != null
      ? `v${v.expoVersion} (code ${v.androidVersionCode})${shortSha ? ` · ${shortSha}` : ''}`
      : v?.label
        ? `${v.label}${shortSha ? ` · ${shortSha}` : ''}`
        : v?.nextBuildId
          ? `build ${v.nextBuildId.slice(0, 8)}${shortSha ? ` · ${shortSha}` : ''}`
          : '版本載入中…';

  return (
    <div
      className={props.className}
      style={{
        fontSize: 11,
        opacity: 0.75,
        ...props.style,
      }}
      title="部署版本（/api/meta/version）"
    >
      {line}
    </div>
  );
}
