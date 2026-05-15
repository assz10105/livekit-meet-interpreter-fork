'use client';

import * as React from 'react';
import { useParticipants } from '@livekit/components-react';
import { useMeetAuth } from '@/components/meet/MeetAuthContext';

type PresenceRow = {
  ts: string;
  type: string;
  displayName?: string;
  username?: string;
  roomName?: string;
  role?: 'owner' | 'member';
};

function formatPresenceTime(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

function presenceTypeLabel(type: string): string {
  switch (type) {
    case 'login':
      return '登入';
    case 'logout':
      return '登出';
    case 'join_room':
      return '進入房間';
    case 'leave_room':
      return '離開房間';
    default:
      return type;
  }
}

export function MeetMembersTab() {
  const meet = useMeetAuth();
  const participants = useParticipants();
  const [events, setEvents] = React.useState<PresenceRow[]>([]);
  const [restricted, setRestricted] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    try {
      const res = await fetch('/api/auth/presence?limit=120', { credentials: 'include' });
      if (!res.ok) {
        setErr(`無法載入紀錄 (${res.status})`);
        return;
      }
      const j = (await res.json()) as { events?: PresenceRow[]; historyRestricted?: boolean };
      setEvents(j.events ?? []);
      setRestricted(!!j.historyRestricted);
      setErr(null);
    } catch {
      setErr('網路錯誤');
    }
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const onlineMembers = React.useMemo(
    () =>
      participants
        .filter((p) => !p.isAgent)
        .map((p) => ({
          id: p.identity,
          name: p.name?.trim() ? p.name : p.identity,
          isLocal: p.isLocal,
        }))
        .filter((p) => p.name),
    [participants],
  );

  const isOwner = meet?.user.role === 'owner';

  return (
    <div className="lk-panel-section">
      <div className="lk-panel-section__title">
        目前在線（{onlineMembers.length}）
        <button type="button" className="lk-3d-button lk-3d-button--ghost lk-3d-button--small" onClick={() => void refresh()}>
          重新整理
        </button>
      </div>
      {onlineMembers.length === 0 ? (
        <div className="lk-panel-section__subtitle">尚未連線完成；加入房間後會顯示目前在線成員。</div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {onlineMembers.map((m) => (
            <li
              key={m.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '7px 9px',
                borderRadius: 10,
                background: 'rgba(15, 23, 42, 0.55)',
                border: '1px solid rgba(34, 197, 94, 0.22)',
              }}
            >
              <span>{m.name}</span>
              <span style={{ fontSize: 11, color: '#86efac' }}>{m.isLocal ? '你 · 在線' : '在線'}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="lk-panel-section__title" style={{ marginTop: 16 }}>
        進出紀錄
      </div>
      {err && <div className="lk-panel-banner lk-panel-banner--error">{err}</div>}
      {restricted && !isOwner && (
        <div className="lk-panel-section__subtitle">完整進出紀錄僅房主可查看；你可從上方「目前在線」得知誰在房內。</div>
      )}
      {(!restricted || isOwner) && events.length === 0 && !err && (
        <div className="lk-panel-section__subtitle">尚無紀錄。</div>
      )}
      {(!restricted || isOwner) && events.length > 0 && (
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            maxHeight: 280,
            overflow: 'auto',
            fontSize: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {[...events].reverse().map((e, i) => (
            <li
              key={`${e.ts}-${i}`}
              style={{
                padding: '6px 8px',
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.55)',
                border: '1px solid rgba(148, 163, 184, 0.15)',
              }}
            >
              <div style={{ opacity: 0.8 }}>{formatPresenceTime(e.ts)}</div>
              <div>
                <strong>{presenceTypeLabel(e.type)}</strong> — {e.displayName ?? e.username ?? '—'}
                {e.role === 'owner' ? '（房主）' : ''}
                {e.roomName ? ` @ ${e.roomName}` : ''}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
