'use client';

import * as React from 'react';
import { notFound, useSearchParams } from 'next/navigation';

import { MeetDisplayNameEditor } from '@/components/meet/MeetDisplayNameEditor';
import { MeetDisplayNamePopover } from '@/components/meet/MeetDisplayNamePopover';
import {
  MeetLatencyBadge,
  type MeetLatencyBadgeRoomLike,
} from '@/components/meet/MeetLatencyBadge';

/**
 * Dev-only 教學素材：
 *
 * - 路由：`/dev/meet-ui-showcase`，只在 `next dev`（`process.env.NODE_ENV === 'development'`）
 *   時可瀏覽；production build 直接回 404，避免 dev mock UI 流到正式環境。
 * - 用途：截圖左上 cluster 的「連線品質 + RTT badge」與「會議中即時改名輸入框」，
 *   配合 `docs/SCREENSHOTS.md` 給使用者看入門教學圖。
 * - 完全不接 LiveKit Room：所有 `room` / `localParticipant` 都用 narrow 介面 mock，
 *   `getStats()` 直接吐固定 `RTCStatsReport`-like Map，讓 badge 顯示 `延遲 38 ms` + `極佳`。
 */

type MockLocalParticipant = {
  name: string;
  identity: string;
  connectionQuality: 'excellent';
  setName: (next: string) => Promise<void>;
  setMetadata: (next: string) => Promise<void>;
  metadata: string;
};

function createMockStats(rttSec: number): Promise<RTCStatsReport> {
  // RTCStatsReport 在執行階段就是個 Map<string, any>；MeetLatencyBadge 透過
  // `stats.forEach((stat) => ...)` 走訪，所以原生 Map 已足夠 mock。
  const map = new Map<string, unknown>();
  map.set('cp:demo', {
    id: 'cp:demo',
    type: 'candidate-pair',
    nominated: true,
    currentRoundTripTime: rttSec,
  });
  return Promise.resolve(map as unknown as RTCStatsReport);
}

function createMockRoom(rttSec: number): MeetLatencyBadgeRoomLike {
  return {
    engine: {
      pcManager: {
        publisher: {
          getStats: () => createMockStats(rttSec),
        },
      },
    },
    localParticipant: {
      identity: 'demo-local',
      connectionQuality: 'excellent',
    },
    on: () => undefined,
    off: () => undefined,
  };
}

function MockFrame({
  title,
  caption,
  width,
  height,
  frameId,
  children,
}: {
  title: string;
  caption: string;
  width: number | string;
  height: number;
  frameId: string;
  children: React.ReactNode;
}) {
  return (
    <section
      data-testid={`showcase-section-${frameId}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        maxWidth: '100%',
      }}
    >
      <header style={{ color: '#cbd5e1', fontSize: 13, fontWeight: 600 }}>{title}</header>
      <div
        style={{
          position: 'relative',
          width,
          maxWidth: '100%',
          height,
          borderRadius: 16,
          overflow: 'hidden',
          // 用深色漸層假裝攝影機畫面，避免白底違和
          background:
            'radial-gradient(120% 80% at 30% 20%, rgba(56,189,248,0.18) 0%, rgba(15,23,42,0.95) 55%, rgba(2,6,23,1) 100%)',
          border: '1px solid rgba(148,163,184,0.25)',
          boxShadow: '0 18px 38px rgba(2,6,23,0.55)',
        }}
        data-testid={`showcase-frame-${frameId}`}
      >
        {children}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            bottom: 16,
            right: 16,
            display: 'flex',
            gap: 8,
            color: '#94a3b8',
            fontSize: 11,
            opacity: 0.75,
          }}
        >
          <span>● 錄製中</span>
          <span aria-hidden>·</span>
          <span>會議中</span>
        </div>
      </div>
      <p style={{ color: '#94a3b8', fontSize: 12, lineHeight: 1.5, margin: 0 }}>{caption}</p>
    </section>
  );
}

export default function MeetUiShowcasePage() {
  if (process.env.NODE_ENV !== 'development') {
    notFound();
  }
  // useSearchParams 需要 Suspense 邊界（Next.js 15 要求）；用一個薄包裹避免
  // page-level static render 把整頁丟成 dynamic rendering。
  return (
    <React.Suspense fallback={<div style={{ color: '#94a3b8', padding: 32 }}>載入中…</div>}>
      <MeetUiShowcaseContent />
    </React.Suspense>
  );
}

function MeetUiShowcaseContent() {
  // 截圖工具可帶 `?focus=wide` 或 `?focus=narrow`，只顯示對應區塊；
  // 預設 `all` 兩塊都顯示，讓人類手動瀏覽教學頁時可一次看完。
  const searchParams = useSearchParams();
  const focusParam = searchParams?.get('focus');
  const focus: 'wide' | 'narrow' | 'all' =
    focusParam === 'wide' || focusParam === 'narrow' ? focusParam : 'all';
  const showWide = focus === 'all' || focus === 'wide';
  const showNarrow = focus === 'all' || focus === 'narrow';

  // 兩個區塊各自獨立 mock，避免一邊改名影響另一邊；只在 module scope 之外 useMemo
  // 確保 React StrictMode double render 時不會重新 alloc 出新的 promise loop。
  const wideRoom = React.useMemo(() => createMockRoom(0.038), []);
  const narrowRoom = React.useMemo(() => createMockRoom(0.038), []);

  const wideParticipant = React.useMemo<MockLocalParticipant>(
    () => ({
      name: '王小明（業務 - 台北）',
      identity: 'demo-local',
      connectionQuality: 'excellent',
      metadata: JSON.stringify({ displayName: '王小明（業務 - 台北）' }),
      setName: async () => {
        /* dev demo：不做事，避免影響截圖 */
      },
      setMetadata: async () => {
        /* dev demo：不做事 */
      },
    }),
    [],
  );

  const narrowParticipant = React.useMemo<MockLocalParticipant>(
    () => ({
      name: '王小明',
      identity: 'demo-local',
      connectionQuality: 'excellent',
      metadata: JSON.stringify({ displayName: '王小明' }),
      setName: async () => {
        /* dev demo */
      },
      setMetadata: async () => {
        /* dev demo */
      },
    }),
    [],
  );

  return (
    <main
      data-testid="meet-ui-showcase"
      style={{
        minHeight: '100vh',
        padding: '32px 28px 48px',
        background: '#020617',
        color: '#e2e8f0',
        fontFamily:
          '"Inter", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif',
      }}
    >
      <header style={{ marginBottom: 28, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
          LiveKit Meet · 進房改名 + 延遲 badge 教學素材
        </h1>
        <p style={{ margin: 0, color: '#94a3b8', fontSize: 13, lineHeight: 1.6 }}>
          這頁僅在 <code>npm run dev</code> 看得到（任務 #84／#85）。所有 RTT、連線品質與其他人看到的名稱
          都是 mock 資料：延遲固定 <strong>38 ms</strong>、連線品質 <strong>極佳</strong>、
          其他人看到的名稱 <strong>王小明</strong>。Production build 直接 404。
        </p>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
          gap: 28,
        }}
      >
        {showWide ? (
          <MockFrame
            frameId="wide"
            title="A · 寬螢幕：左上 cluster（延遲 badge + 即時改名）"
            caption="會議畫面左上角會同時顯示「連線 極佳 · 延遲 38 ms」badge 與「我的顯示名」輸入框；改完按「儲存」會呼叫 LocalParticipant.setName() 同步給其他成員。"
            width={760}
            height={420}
          >
          <div
            data-testid="showcase-wide-cluster"
            style={{
              position: 'absolute',
              top: 12,
              left: 12,
              zIndex: 12,
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <MeetLatencyBadge room={wideRoom} localParticipant={wideParticipant} />
            <MeetDisplayNameEditor variant="inline" localParticipant={wideParticipant} />
          </div>
          <div
            aria-hidden
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 120,
              height: 120,
              borderRadius: '50%',
              background: 'rgba(148,163,184,0.18)',
              border: '1px solid rgba(148,163,184,0.35)',
              display: 'grid',
              placeItems: 'center',
              color: '#cbd5e1',
              fontSize: 36,
              fontWeight: 700,
            }}
          >
            王
          </div>
        </MockFrame>
        ) : null}

        {showNarrow ? (
        <MockFrame
          frameId="narrow"
          title="B · 窄螢幕：改名 popover（行動裝置 / 直式視窗）"
          caption="當左上 cluster 空間不夠時，會議改名會收成觸發按鈕「目前名稱：…」，點開後跳 popover；popover 內套用同一個 MeetDisplayNameEditor 的 popover variant，所以行為一致。"
          width={360}
          height={620}
        >
          <div
            data-testid="showcase-narrow-cluster"
            style={{
              position: 'absolute',
              top: 12,
              left: 12,
              zIndex: 12,
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <MeetLatencyBadge room={narrowRoom} localParticipant={narrowParticipant} />
            <MeetDisplayNamePopover localParticipant={narrowParticipant} open />
          </div>
          <div
            aria-hidden
            style={{
              position: 'absolute',
              bottom: 24,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 90,
              height: 90,
              borderRadius: '50%',
              background: 'rgba(148,163,184,0.18)',
              border: '1px solid rgba(148,163,184,0.35)',
              display: 'grid',
              placeItems: 'center',
              color: '#cbd5e1',
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            王
          </div>
        </MockFrame>
        ) : null}
      </div>

      <footer style={{ marginTop: 32, color: '#475569', fontSize: 11, lineHeight: 1.6 }}>
        Dev-only route · 路徑 <code>app/dev/meet-ui-showcase/page.tsx</code> · 對應任務 #84
        / #85 / #86 ·{' '}
        <a
          href="https://github.com/livekit/components-js"
          style={{ color: '#64748b', textDecoration: 'underline' }}
        >
          LiveKit Components 文件
        </a>
        。
      </footer>
    </main>
  );
}
