'use client';

import * as React from 'react';

/**
 * 連線品質與 RTT badge：
 *
 * - `connectionQuality` 來自 `livekit-client` 的 `Participant.connectionQuality`
 *   （Excellent / Good / Poor / Lost / Unknown），對應顯示繁中文字與顏色 dot。
 *   除了用 props 帶入的初值之外，本元件會 subscribe `RoomEvent.ConnectionQualityChanged`
 *   並只在事件對象的 identity 等於 `room.localParticipant.identity` 時更新狀態，
 *   避免遠端參與者的品質改變影響到本機 UI。
 * - RTT 透過 `room.engine.pcManager?.publisher.getStats()` 撈 nominated candidate-pair
 *   的 `currentRoundTripTime`（單位秒）轉成 ms。`getStats()` 為 standard public API，
 *   但 `room.engine` 是 livekit-client 的內部結構，所以全部用 narrow 介面 + try/catch
 *   包覆，任一步驟失敗都直接 fallback 顯示「延遲 -- ms」而不讓 UI 崩潰。
 * - 預設每 5 秒輪詢一次；分頁進入背景（`document.visibilityState === 'hidden'`）時暫停，
 *   回到前台後立即補抓一次。元件 unmount 時清掉 setInterval。
 */
export type ConnectionQualityLike = 'excellent' | 'good' | 'poor' | 'lost' | 'unknown' | string;

/**
 * `room.on(...)` 與 `room.off(...)` 的 narrow 介面：
 *
 * - 名稱用 `'connectionQualityChanged'` 字面量是為了讓測試不必 import `livekit-client`
 *   的 `RoomEvent` 列舉；正式使用時 production code 會以 `RoomEvent.ConnectionQualityChanged`
 *   傳入，兩者的字面量值一致（livekit-client 將其定義為字串 `'connectionQualityChanged'`）。
 */
export type ConnectionQualityChangedListener = (
  quality: ConnectionQualityLike,
  participant?: { identity?: string } | null,
) => void;

export type MeetLatencyBadgeRoomLike = {
  engine?: {
    pcManager?: {
      publisher?: {
        getStats?: () => Promise<RTCStatsReport>;
      };
    };
  };
  localParticipant?: {
    identity?: string;
    connectionQuality?: ConnectionQualityLike;
  };
  on?: (event: 'connectionQualityChanged', listener: ConnectionQualityChangedListener) => unknown;
  off?: (event: 'connectionQualityChanged', listener: ConnectionQualityChangedListener) => unknown;
};

export type MeetLatencyBadgeParticipantLike = {
  identity?: string;
  connectionQuality?: ConnectionQualityLike;
};

export type MeetLatencyBadgeProps = {
  room?: MeetLatencyBadgeRoomLike | null;
  localParticipant?: MeetLatencyBadgeParticipantLike | null;
  /** 預設 5 秒；最低 1 秒。 */
  refreshIntervalMs?: number;
  /** 預設 true。`document.visibilityState === 'hidden'` 時暫停輪詢。 */
  pauseOnHidden?: boolean;
  className?: string;
};

type QualityDescriptor = {
  label: string;
  /** 主色（dot + 文字 accent） */
  color: string;
  /** 背景輕微底色 */
  bg: string;
};

const QUALITY_TABLE: Record<string, QualityDescriptor> = {
  excellent: { label: '極佳', color: '#22c55e', bg: 'rgba(34,197,94,0.18)' },
  good: { label: '良好', color: '#84cc16', bg: 'rgba(132,204,22,0.18)' },
  poor: { label: '不穩', color: '#f59e0b', bg: 'rgba(245,158,11,0.20)' },
  lost: { label: '失聯', color: '#ef4444', bg: 'rgba(239,68,68,0.20)' },
  unknown: { label: '未知', color: '#94a3b8', bg: 'rgba(148,163,184,0.18)' },
};

const CONNECTION_QUALITY_CHANGED_EVENT = 'connectionQualityChanged' as const;
const DEFAULT_QUALITY: ConnectionQualityLike = 'unknown';
const DEFAULT_INTERVAL_MS = 5_000;
const MIN_INTERVAL_MS = 1_000;

function describeQuality(value: ConnectionQualityLike | undefined | null): QualityDescriptor {
  const key = typeof value === 'string' ? value.toLowerCase() : 'unknown';
  return QUALITY_TABLE[key] ?? QUALITY_TABLE.unknown!;
}

/** 內部：把 `RTCStatsReport` 攤平成 array 走訪，挑 nominated candidate-pair 的 RTT (ms)。 */
function pickNominatedRttMs(stats: RTCStatsReport | null | undefined): number | null {
  if (!stats) return null;
  let candidate: number | null = null;
  try {
    stats.forEach((stat: unknown) => {
      if (!stat || typeof stat !== 'object') return;
      const s = stat as { type?: string; nominated?: boolean; currentRoundTripTime?: number };
      if (s.type !== 'candidate-pair') return;
      if (s.nominated !== true) return;
      const rtt = typeof s.currentRoundTripTime === 'number' ? s.currentRoundTripTime : null;
      if (rtt == null || !Number.isFinite(rtt) || rtt < 0) return;
      candidate = Math.round(rtt * 1000);
    });
  } catch {
    return null;
  }
  return candidate;
}

async function readRttFromRoom(room: MeetLatencyBadgeRoomLike | null | undefined): Promise<number | null> {
  if (!room) return null;
  try {
    const getStats = room.engine?.pcManager?.publisher?.getStats;
    if (typeof getStats !== 'function') return null;
    const report = await getStats();
    return pickNominatedRttMs(report);
  } catch {
    return null;
  }
}

export function MeetLatencyBadge(props: MeetLatencyBadgeProps) {
  const refreshIntervalMs = Math.max(MIN_INTERVAL_MS, props.refreshIntervalMs ?? DEFAULT_INTERVAL_MS);
  const pauseOnHidden = props.pauseOnHidden !== false;
  const [rttMs, setRttMs] = React.useState<number | null>(null);
  const initialQuality: ConnectionQualityLike =
    props.localParticipant?.connectionQuality ?? DEFAULT_QUALITY;
  const [quality, setQuality] = React.useState<ConnectionQualityLike>(initialQuality);
  const mountedRef = React.useRef(true);
  const inflightRef = React.useRef(false);

  const roomRef = React.useRef(props.room ?? null);
  React.useEffect(() => {
    roomRef.current = props.room ?? null;
  }, [props.room]);

  // 當 props.localParticipant.connectionQuality 在父層改變時（例如初次連線拿到品質），
  // 同步到本地 state；後續以 ConnectionQualityChanged 事件為準。
  React.useEffect(() => {
    if (props.localParticipant?.connectionQuality === undefined) return;
    setQuality(props.localParticipant.connectionQuality);
  }, [props.localParticipant?.connectionQuality]);

  const refresh = React.useCallback(async () => {
    if (inflightRef.current) return;
    inflightRef.current = true;
    try {
      const next = await readRttFromRoom(roomRef.current);
      if (!mountedRef.current) return;
      setRttMs(next);
    } finally {
      inflightRef.current = false;
    }
  }, []);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const isHidden = () =>
      pauseOnHidden && typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const tick = () => {
      if (!mountedRef.current) return;
      if (isHidden()) return;
      void refresh();
    };
    const id = window.setInterval(tick, refreshIntervalMs);
    let visibilityListener: (() => void) | null = null;
    if (pauseOnHidden && typeof document !== 'undefined') {
      visibilityListener = () => {
        if (document.visibilityState === 'visible') {
          void refresh();
        }
      };
      document.addEventListener('visibilitychange', visibilityListener);
    }
    return () => {
      window.clearInterval(id);
      if (visibilityListener && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', visibilityListener);
      }
    };
  }, [refresh, refreshIntervalMs, pauseOnHidden]);

  // 訂閱 LiveKit 房間 `RoomEvent.ConnectionQualityChanged`：
  // 只在事件對象 identity 等於本機 `room.localParticipant.identity` 時更新；
  // 拿不到 room.on / off 時直接 noop（narrow 介面 fallback）。
  const localIdentity = props.localParticipant?.identity;
  React.useEffect(() => {
    const room = props.room ?? null;
    if (!room) return undefined;
    const on = room.on;
    const off = room.off;
    if (typeof on !== 'function' || typeof off !== 'function') return undefined;
    const listener: ConnectionQualityChangedListener = (nextQuality, participant) => {
      const eventIdentity = participant?.identity;
      const myIdentity = room.localParticipant?.identity ?? localIdentity;
      if (myIdentity === undefined || eventIdentity === undefined) return;
      if (eventIdentity !== myIdentity) return;
      if (!mountedRef.current) return;
      setQuality(nextQuality);
    };
    on.call(room, CONNECTION_QUALITY_CHANGED_EVENT, listener);
    return () => {
      try {
        off.call(room, CONNECTION_QUALITY_CHANGED_EVENT, listener);
      } catch {
        /* 拆 listener 失敗時忽略，避免 unmount 階段 throw */
      }
    };
  }, [props.room, localIdentity]);

  const qualityDescriptor = describeQuality(quality);
  const rttLabel = typeof rttMs === 'number' && Number.isFinite(rttMs)
    ? `延遲 ${rttMs} ms`
    : '延遲 -- ms';

  return (
    <div
      className={`lk-meet-latency-badge${props.className ? ` ${props.className}` : ''}`}
      data-testid="meet-latency-badge"
      role="status"
      aria-live="polite"
      title={`連線品質：${qualityDescriptor.label}；${rttLabel}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        background: qualityDescriptor.bg,
        border: '1px solid rgba(255,255,255,0.18)',
        borderRadius: 999,
        padding: '4px 10px',
        color: '#e2e8f0',
        fontSize: 12,
        lineHeight: 1.2,
        backdropFilter: 'blur(6px)',
      }}
    >
      <span
        aria-hidden
        data-testid="meet-latency-badge-dot"
        style={{
          display: 'inline-block',
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: qualityDescriptor.color,
          boxShadow: `0 0 0 2px rgba(255,255,255,0.08)`,
        }}
      />
      <span data-testid="meet-latency-badge-quality" style={{ fontWeight: 600 }}>
        連線 {qualityDescriptor.label}
      </span>
      <span aria-hidden style={{ opacity: 0.4 }}>·</span>
      <span data-testid="meet-latency-badge-rtt" style={{ opacity: 0.92 }}>
        {rttLabel}
      </span>
    </div>
  );
}
