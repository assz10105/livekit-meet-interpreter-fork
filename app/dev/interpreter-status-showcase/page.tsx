'use client';

import * as React from 'react';
import { notFound, useSearchParams } from 'next/navigation';

import { SubtitleBar } from '@/components/interpreter/SubtitleBar';
import type { AgentDisplayStatus } from '@/components/interpreter/AgentStatusBadge';
import { useNowEverySecond } from '@/hooks/useNowEverySecond';

/**
 * Dev-only 教學素材（任務 #88）：
 *
 * - 路由：`/dev/interpreter-status-showcase`，只在 `next dev`
 *   （`process.env.NODE_ENV === 'development'`）時可瀏覽；production build 直接 404。
 * - 用途：截圖
 *   1) AI 控制面板上方「正在講話」綠條 vs 「目前無人交談」灰待命列；
 *   2) 底部字幕健康度膠囊的 4 種 tone（ok / info / warn / error）。
 * - 完全不接 LiveKit Room：面板列直接套樣式 class，字幕條走 SubtitleBar 的 idle 路徑
 *   並餵不同 `agentWireStatus`／`agentLastSeenAt`。
 */

type FrameTone = 'panel' | 'stage';

function MockFrame({
  title,
  caption,
  width,
  height,
  frameId,
  tone,
  children,
}: {
  title: string;
  caption: string;
  width: number | string;
  height: number;
  frameId: string;
  tone: FrameTone;
  children: React.ReactNode;
}) {
  const background =
    tone === 'panel'
      ? // 與 .lk-interpreter-panel 同款的深色漸層，截圖時看起來與真實面板一致
        'radial-gradient(120% 80% at 0% 0%, rgba(56,189,248,0.12), transparent 60%), radial-gradient(80% 60% at 100% 100%, rgba(168,85,247,0.10), transparent 65%), #0b1120'
      : // 假裝攝影機畫面，模擬 SubtitleBar 疊在 stage 上的位置
        'radial-gradient(120% 80% at 30% 20%, rgba(56,189,248,0.18) 0%, rgba(15,23,42,0.95) 55%, rgba(2,6,23,1) 100%)';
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
          background,
          border: '1px solid rgba(148,163,184,0.25)',
          boxShadow: '0 18px 38px rgba(2,6,23,0.55)',
        }}
        data-testid={`showcase-frame-${frameId}`}
      >
        {children}
      </div>
      <p style={{ color: '#94a3b8', fontSize: 12, lineHeight: 1.5, margin: 0 }}>{caption}</p>
    </section>
  );
}

/** AI 控制面板「正在講話 / 目前無人交談」狀態列（純 CSS class，與 InterpreterPanel.tsx 一致）。 */
function PanelSpeakingSummary(props: { idle: boolean; names?: string[] }) {
  const idle = props.idle;
  const names = props.names ?? [];
  return (
    <div
      className={`lk-panel-speaking-summary${idle ? ' lk-panel-speaking-summary--idle' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span
        className={`lk-panel-speaking-summary__pulse${
          idle ? ' lk-panel-speaking-summary__pulse--idle' : ''
        }`}
        aria-hidden
      />
      <span className="lk-panel-speaking-summary__label">
        {idle ? '目前無人交談' : '正在講話'}
      </span>
      <span className="lk-panel-speaking-summary__names">
        {idle
          ? '等待開麥或 AI 口譯員連線'
          : `${names.slice(0, 4).join('、')}${names.length > 4 ? ` 等 ${names.length} 人` : ''}`}
      </span>
    </div>
  );
}

type SubtitleHealthCase = {
  tone: 'ok' | 'info' | 'warn' | 'error';
  status: AgentDisplayStatus;
  lastSeenOffsetMs: number | null;
  caption: string;
};

const SUBTITLE_CASES: SubtitleHealthCase[] = [
  {
    tone: 'ok',
    status: 'listening',
    lastSeenOffsetMs: 1500,
    caption: 'ok · listening：Agent 正常聆聽，圓點呼吸燈常亮',
  },
  {
    tone: 'info',
    status: 'connecting',
    lastSeenOffsetMs: 2500,
    caption: 'info · connecting：剛 join，等 OpenAI Realtime 建立 session',
  },
  {
    tone: 'warn',
    status: 'offline',
    lastSeenOffsetMs: 12_000,
    caption: 'warn · offline：data channel 12 秒沒收到 agent 訊號',
  },
  {
    tone: 'error',
    status: 'error',
    lastSeenOffsetMs: 120_000,
    caption: 'error · error：agent 回報錯誤，2 分鐘沒新訊號',
  },
];

export default function InterpreterStatusShowcasePage() {
  if (process.env.NODE_ENV !== 'development') {
    notFound();
  }
  return (
    <React.Suspense fallback={<div style={{ color: '#94a3b8', padding: 32 }}>載入中…</div>}>
      <InterpreterStatusShowcaseContent />
    </React.Suspense>
  );
}

function InterpreterStatusShowcaseContent() {
  const searchParams = useSearchParams();
  const focusParam = searchParams?.get('focus');
  const focus: 'panel' | 'subtitle' | 'all' =
    focusParam === 'panel' || focusParam === 'subtitle' ? focusParam : 'all';
  const showPanel = focus === 'all' || focus === 'panel';
  const showSubtitle = focus === 'all' || focus === 'subtitle';

  const now = useNowEverySecond();

  return (
    <main
      data-testid="interpreter-status-showcase"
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
          AI 面板待命列 + 字幕健康度膠囊（任務 #88）
        </h1>
        <p style={{ margin: 0, color: '#94a3b8', fontSize: 13, lineHeight: 1.6 }}>
          這頁僅在 <code>npm run dev</code> 看得到。所有畫面都是 mock：面板列直接套
          <code> .lk-panel-speaking-summary </code>
          樣式；字幕健康度膠囊走 <code>SubtitleBar</code> 的 idle 路徑，餵不同的
          <code> agentWireStatus </code>。Production build 直接 404。
        </p>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
          gap: 28,
        }}
      >
        {showPanel ? (
          <MockFrame
            frameId="panel-summary"
            tone="panel"
            title="A · AI 控制面板：「正在講話」綠條 vs 「目前無人交談」灰待命列"
            caption="任務 #84/#85 之後新增；綠條 sticky 在面板內容區頂端，無人時轉中性灰避免使用者疑惑「面板是不是壞了」。"
            width={520}
            height={240}
          >
            <div
              data-testid="showcase-panel-stack"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                padding: 18,
              }}
            >
              <PanelSpeakingSummary
                idle={false}
                names={['牛魔王', 'Indonesian company meeting']}
              />
              <PanelSpeakingSummary idle={true} />
            </div>
          </MockFrame>
        ) : null}

        {showSubtitle ? (
          <MockFrame
            frameId="subtitle-health"
            tone="stage"
            title="B · 底部字幕健康度膠囊（4 tone）"
            caption="latest 為空時，SubtitleBar 渲染右靠的 mini agent 健康度膠囊；圓點與邊框依 agent tone 染色，連線中／聆聽中會脈動，最後訊號秒數每秒更新。"
            width={520}
            height={320}
          >
            <div
              data-testid="showcase-subtitle-stack"
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
                gap: 6,
                padding: 12,
              }}
            >
              {SUBTITLE_CASES.map((c) => (
                <React.Fragment key={c.tone}>
                  <SubtitleBar
                    latest={null}
                    mode="compact"
                    agentWireStatus={c.status}
                    agentLastSeenAt={c.lastSeenOffsetMs == null ? undefined : now - c.lastSeenOffsetMs}
                    agentStatusDetail={c.caption}
                  />
                </React.Fragment>
              ))}
            </div>
          </MockFrame>
        ) : null}
      </div>

      <footer style={{ marginTop: 32, color: '#475569', fontSize: 11, lineHeight: 1.6 }}>
        Dev-only route · 路徑 <code>app/dev/interpreter-status-showcase/page.tsx</code> · 對應任務
        #88（延伸自 #84／#85／#86／#87）。
      </footer>
    </main>
  );
}
