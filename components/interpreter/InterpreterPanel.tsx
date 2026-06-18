'use client';

import * as React from 'react';
import { useInterpreterPublicSettings } from '@/components/interpreter/InterpreterPublicSettingsContext';
import { useSafeMutation } from '@/hooks/useSafeFetch';
import {
  getAgentDisplayLabel,
  getAgentTone,
  type AgentDisplayStatus,
} from '@/components/interpreter/AgentStatusBadge';
import {
  InterpreterGlossarySection,
  InterpreterUsageSection,
} from '@/components/interpreter/InterpreterUsageAndGlossary';
import {
  InterpreterSettingsForm,
  type PublicSettings,
} from '@/components/interpreter/InterpreterSettingsForm';
import { InterpreterTranscriptsSection } from '@/components/interpreter/InterpreterTranscriptsSection';
import { MicAudioConstraintsPanel } from '@/components/interpreter/MicAudioConstraintsPanel';
import { AgentControlPanel } from '@/components/interpreter/AgentControlPanel';
import {
  InterpreterListenLanguagePicker,
  type InterpreterListenLanguageParticipant,
} from '@/components/interpreter/InterpreterListenLanguagePicker';
import { InterpreterSpeakLanguagePicker } from '@/components/interpreter/InterpreterSpeakLanguagePicker';
import { MeetMembersTab } from '@/components/meet/MeetMembersTab';
import { MeetVersionFooter } from '@/components/meet/MeetVersionFooter';
import { useMeetAuth } from '@/components/meet/MeetAuthContext';
import { TranscriptList } from '@/components/interpreter/TranscriptList';
import { InterpreterTextTranslator } from '@/components/interpreter/InterpreterTextTranslator';
import {
  InterpreterRoomDeploymentSummary,
  shouldShowRoomDeploymentSummary,
} from '@/components/interpreter/InterpreterRoomDeploymentSummary';
import { InterpreterBillingNotice } from '@/components/interpreter/InterpreterBillingNotice';
import { useInterpreterUsagePublicOptional } from '@/components/interpreter/InterpreterUsagePublicContext';
import type { TextTranslationEntry, TranscriptEntry } from '@/lib/interpreter/types';
import type { PublishLocalTextTranslationInput } from '@/hooks/useInterpreterMessages';
import { useNowEverySecond } from '@/hooks/useNowEverySecond';
import { useInterpreterAgentMicPublished } from '@/hooks/useInterpreterAgentMicPublished';
import {
  computeInterpreterMicMismatch,
  getInterpreterMicMismatchHint,
} from '@/lib/interpreter/interpreterAgentMic';
import type { Participant } from 'livekit-client';

type Tab =
  | 'subtitles'
  | 'text-translate'
  | 'settings'
  | 'usage'
  | 'glossary'
  | 'transcripts'
  | 'presence';

type Tone = 'ok' | 'warn' | 'error' | 'info';

const TAB_LABEL: Record<Tab, string> = {
  subtitles: '即時字幕',
  'text-translate': '打字翻譯',
  settings: 'AI 設定',
  usage: '用量與成本',
  glossary: '詞庫',
  transcripts: '逐字稿',
  presence: '成員／日誌',
};

function StatusCard(props: {
  label: string;
  value: string;
  detail?: string;
  hint?: string;
  tone: Tone;
  action?: { label: string; onClick: () => void; tone?: Tone };
  /** 額外顯示在卡片底部的 footer 元素（例如連線健康度摘要）。 */
  footer?: React.ReactNode;
}) {
  const toneClass = `lk-status-card lk-status-card--${props.tone}`;
  const buttonToneClass =
    props.action?.tone === 'ok'
      ? 'lk-3d-button lk-3d-button--success lk-3d-button--small'
      : props.action?.tone === 'warn'
        ? 'lk-3d-button lk-3d-button--warn lk-3d-button--small'
        : props.action?.tone === 'error'
          ? 'lk-3d-button lk-3d-button--danger lk-3d-button--small'
          : 'lk-3d-button lk-3d-button--primary lk-3d-button--small';
  return (
    <div className={toneClass}>
      <div className="lk-status-card__label">{props.label}</div>
      <div className="lk-status-card__value">{props.value}</div>
      {props.detail && <div className="lk-status-card__detail">{props.detail}</div>}
      {props.hint && <div className="lk-status-card__hint">{props.hint}</div>}
      {props.action && (
        <button
          type="button"
          className={`${buttonToneClass} lk-status-card__action`}
          onClick={props.action.onClick}
        >
          {props.action.label}
        </button>
      )}
      {props.footer && <div className="lk-status-card__footer">{props.footer}</div>}
    </div>
  );
}

function formatRelativeFromNow(now: number, then: number | undefined): string {
  if (!then) return '尚未收到';
  const diff = Math.max(0, now - then);
  const sec = Math.round(diff / 1000);
  if (sec < 5) return '剛剛收到';
  if (sec < 60) return `${sec} 秒前`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} 分鐘前`;
  const hr = Math.round(min / 60);
  return `${hr} 小時前`;
}

function AgentHealthFooter(props: { lastSeenAt?: number; hasSignal: boolean }) {
  const now = useNowEverySecond();
  const label = formatRelativeFromNow(now, props.lastSeenAt);
  const ageSec = props.lastSeenAt ? Math.round((now - props.lastSeenAt) / 1000) : Infinity;
  const tone = !props.lastSeenAt ? 'idle' : ageSec > 30 && props.hasSignal ? 'warn' : 'ok';
  return (
    <span className={`lk-agent-health lk-agent-health--${tone}`} aria-live="polite">
      <span className="lk-agent-health__dot" aria-hidden />
      <span>連線健康度：最後一次訊號 {label}</span>
    </span>
  );
}

type PrefKey = 'enableSubtitles' | 'enableTranslatedAudio';

export function InterpreterPanel(props: {
  open: boolean;
  onClose: () => void;
  entries: TranscriptEntry[];
  partialEntry?: TranscriptEntry | null;
  onClearDisplay?: () => void;
  agentWireStatus?: AgentDisplayStatus;
  agentStatusDetail?: string;
  agentLastSeenAt?: number;
  hasPartial?: boolean;
  onDevSendFinal?: () => void | Promise<void>;
  onDevSendAgentStatus?: () => void | Promise<void>;
  /** LiveKit 房名，用於伺服器逐字稿 API */
  roomName?: string;
  partialLatencyMs?: number;
  /** 窄螢幕底部 sheet 內顯示「正在講話」摘要（與舞台 overlay 同步） */
  speakingNow?: Participant[];
  /** 本機 LiveKit participant；用於同步個人收聽語言 metadata。 */
  localParticipant?: InterpreterListenLanguageParticipant | null;
  /** #87：打字翻譯 entries（與 entries 字幕分流）。 */
  textEntries?: TextTranslationEntry[];
  /** #87：本機送出打字翻譯後 server→broadcast 的 helper。 */
  publishLocalTextTranslation?: (input: PublishLocalTextTranslationInput) => Promise<void>;
  /** 父層遞增時切到「用量與成本」分頁（例如控制列計費 chip 點擊）（#91）。 */
  openToUsageNonce?: number;
}) {
  const meetAuth = useMeetAuth();
  const isOwner = meetAuth?.user.role === 'owner';
  const fixedRoomName = meetAuth?.defaultRoomName ?? props.roomName ?? '';
  const agentTarget = meetAuth?.agentTargetRoom ?? fixedRoomName;

  const [activeTab, setActiveTab] = React.useState<Tab>('subtitles');
  const settingsState = useInterpreterPublicSettings();
  React.useEffect(() => {
    if (props.openToUsageNonce == null || props.openToUsageNonce <= 0) return;
    setActiveTab('usage');
  }, [props.openToUsageNonce]);
  const subtitleToggle = useSafeMutation();
  const audioToggle = useSafeMutation();

  const isDev = process.env.NODE_ENV === 'development';
  const showRoomDeploymentSummary =
    !!meetAuth && shouldShowRoomDeploymentSummary(isOwner, process.env.NODE_ENV);
  const liveCount = props.entries.length + (props.hasPartial ? 1 : 0);

  const settings = settingsState.data;
  const agentStatus = props.agentWireStatus;
  const usageShared = useInterpreterUsagePublicOptional();
  const estTwdDay = usageShared?.data?.estTwdDay;
  const agentMicState = useInterpreterAgentMicPublished();

  const togglePref = React.useCallback(
    async (key: PrefKey, next: boolean, mutation: ReturnType<typeof useSafeMutation>) => {
      if (!settings) return;
      const result = await mutation.run(
        async (signal) => {
          const res = await fetch('/api/interpreter/settings/preferences', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [key]: next }),
            signal,
            credentials: 'include',
          });
          if (!res.ok) {
            let message = `HTTP ${res.status}`;
            try {
              const body = (await res.json()) as { error?: string };
              if (body?.error) message = body.error;
            } catch {
              /* ignore */
            }
            throw new Error(message);
          }
          return res;
        },
        // 訊息要明確「動作完成」，不要殘留「同步中」字樣讓使用者以為按鈕還在 loading；
        // `useSafeMutation` 預設會在 4 秒後自動把 info 清掉。
        { successMessage: next ? '已啟用 ✓' : '已停用 ✓' },
      );
      if (!result) return;
      try {
        await settingsState.refresh();
      } catch (err) {
        // `useSafeFetch.refresh` 內部已 swallow error，但保險起見再包一層，避免外層 onClick 不小心收到 unhandled rejection。
        console.warn(
          '[interpreter] 偏好設定儲存後 refresh 失敗',
          err instanceof Error ? err.message : err,
        );
      }
    },
    [settings, settingsState],
  );

  // 衍生 OpenAI Key 狀態（只描述 key 本身，不混入 Agent 連線）
  const keyTone: Tone = settings ? (settings.openaiKeyConfigured ? 'ok' : 'error') : 'info';
  const keyValue = settings ? (settings.openaiKeyConfigured ? '已設定' : '未設定') : '載入中…';
  const keyDetail = settings?.openaiKeyConfigured
    ? settings.maskedOpenAIKey || ''
    : settings
      ? '未設定 OpenAI Key 將無法翻譯'
      : '';
  const keyHint =
    settings && !settings.openaiKeyConfigured ? '到「AI 設定」分頁輸入 sk- 開頭的 Key' : undefined;

  // Agent 狀態：只看 LiveKit data channel 是否收到 translator-agent 的訊號。
  // 與 OpenAI Key 是否設定**無關**——key 已存在不代表 agent 服務已啟動並加入房間。
  const keyConfigured = settings?.openaiKeyConfigured ?? false;
  const agentMissing = !agentStatus || agentStatus === 'disabled' || agentStatus === 'offline';
  const agentTone: Tone = getAgentTone(agentStatus);
  const agentValue = agentMissing
    ? keyConfigured
      ? 'AI 口譯員：等待 Agent 連線'
      : 'AI 口譯員：未設定（缺 OpenAI Key）'
    : getAgentDisplayLabel(agentStatus, props.agentStatusDetail);
  const agentDetail =
    agentStatus === 'listening' ||
    agentStatus === 'translating' ||
    agentStatus === 'speaking' ||
    agentStatus === 'source_transcript_missing' ||
    agentStatus === 'source_silence' ||
    agentStatus === 'mic_overload'
      ? `已收到 ${liveCount} 筆字幕事件`
      : agentStatus === 'connecting'
        ? '正在等待 Translator Agent 連線…'
        : agentStatus === 'idle'
          ? props.agentStatusDetail ||
            'OpenAI 已待機（房間目前無人發言，下一次有效發言會自動重新連線）'
          : agentStatus === 'error'
            ? props.agentStatusDetail || 'Agent 回報錯誤，請查看 Agent log'
            : '本房間尚未收到 translator-agent 訊號';
  const agentHint =
    agentStatus === 'error'
      ? '請查看 Agent log 或重新啟動 translator-agent'
      : agentMissing
        ? keyConfigured
          ? `OpenAI Key 已設定，但仍需在伺服器啟動 translator-agent 並讓它加入此會議房。請確認伺服器環境變數 TARGET_ROOM 與此站固定房名一致（目前房名：${fixedRoomName}；建議 TARGET_ROOM=${agentTarget}）。`
          : '需先設定 OpenAI Key，再啟動 translator-agent 服務'
        : undefined;

  // 字幕狀態
  const subtitleEnabled = settings?.enableSubtitles ?? false;
  const subtitleTone: Tone = subtitleEnabled
    ? props.entries.length > 0 || props.hasPartial
      ? 'ok'
      : 'info'
    : 'warn';
  const subtitleValue = subtitleEnabled
    ? props.entries.length > 0 || props.hasPartial
      ? `運作中（${liveCount} 筆）`
      : '已啟用，等待字幕'
    : '已停用';
  const subtitleHint = subtitleToggle.error
    ? `字幕開關失敗：${subtitleToggle.error}`
    : subtitleToggle.info
      ? subtitleToggle.info
      : subtitleEnabled
        ? undefined
        : isOwner
          ? '按右側按鈕直接啟用，或到「AI 設定」勾選'
          : '字幕由房主在「AI 設定」或房主專用快捷開關控制。';

  // 翻譯語音
  const audioEnabled = settings?.enableTranslatedAudio ?? false;
  // #99 follow-up：Translator Agent 的 LiveKit token 是 process 啟動瞬間依
  // `enableTranslatedAudio` 決定 `can_publish` / `can_publish_sources=microphone`；
  // 切換此 toggle 後必須按 AGENT 控制的「重啟 Agent」才會生效，否則 LiveKit 會把
  // translator-agent 畫成「無 mic／鎖頭」即使 UI 顯示已啟用。
  // #100：直接從 LiveKit 房間偵測 translator-agent 是否真的發布了翻譯 mic；不一致時改紅燈。
  const micMismatch = computeInterpreterMicMismatch(
    audioEnabled,
    agentStatus,
    agentMicState,
  );
  const audioTone: Tone = micMismatch ? 'error' : audioEnabled ? 'ok' : 'info';
  const audioValue = micMismatch ? '未發布翻譯音訊' : audioEnabled ? '已啟用' : '預設關閉';
  const audioRestartHint = isOwner
    ? '切換此開關後請按下方 AGENT 控制的「重啟 Agent」才會在 LiveKit 真正生效，否則 Translator Agent 仍顯示鎖頭。'
    : null;
  // #103：MVP 階段只保證雙向字幕；語音翻譯保留給 Phase 2，房主仍可手動開但要明確
  // 告知可能不穩定，避免使用者誤以為已正式上線。
  const audioMvpPhaseHint = '目前 MVP 僅支援即時字幕；語音翻譯為 Phase 2，啟用後可能不穩定。';
  const audioHint = audioToggle.error
    ? `語音翻譯開關失敗：${audioToggle.error}`
    : micMismatch
      ? getInterpreterMicMismatchHint(isOwner)
      : audioToggle.info
        ? audioRestartHint
          ? `${audioToggle.info}（${audioRestartHint}）${audioMvpPhaseHint}`
          : `${audioToggle.info}（${audioMvpPhaseHint}）`
        : audioEnabled
          ? audioRestartHint
            ? `你講話時本機不播放翻譯語音，避免重複收音；聽他人翻譯仍建議耳機。${audioRestartHint}${audioMvpPhaseHint}`
            : `你講話時本機不播放翻譯語音，避免重複收音；聽他人翻譯仍建議耳機。${audioMvpPhaseHint}`
          : isOwner
            ? `按右側按鈕直接啟用。${audioRestartHint ?? ''}${audioMvpPhaseHint}`
            : `翻譯語音由房主控制。${audioMvpPhaseHint}`;

  const textEntriesCount = props.textEntries?.length ?? 0;

  const tabs: Array<{
    id: Tab;
    label: string;
    badge?: { text: string; tone?: 'default' | 'warn' | 'error' };
  }> = [
    {
      id: 'subtitles',
      label: TAB_LABEL.subtitles,
      badge:
        props.entries.length > 0
          ? { text: String(props.entries.length) }
          : props.hasPartial
            ? { text: '·', tone: 'default' }
            : undefined,
    },
    {
      id: 'text-translate' as const,
      label: TAB_LABEL['text-translate'],
      badge: textEntriesCount > 0 ? { text: String(textEntriesCount) } : undefined,
    },
    ...(isOwner
      ? ([
          {
            id: 'settings' as const,
            label: TAB_LABEL.settings,
            badge:
              settings && !settings.openaiKeyConfigured
                ? { text: '!', tone: 'error' as const }
                : undefined,
          },
        ] as const)
      : []),
    { id: 'usage', label: TAB_LABEL.usage },
    { id: 'glossary', label: TAB_LABEL.glossary },
    { id: 'transcripts', label: TAB_LABEL.transcripts },
    { id: 'presence', label: TAB_LABEL.presence },
  ];

  const copyDiagnostics = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    const payload = {
      time: new Date().toISOString(),
      room: props.roomName ?? '',
      agentStatus: agentStatus ?? 'disabled',
      agentDetail: props.agentStatusDetail ?? '',
      openaiKeyConfigured: settings?.openaiKeyConfigured ?? false,
      maskedOpenAIKey: settings?.maskedOpenAIKey ?? '',
      enableSubtitles: settings?.enableSubtitles ?? false,
      enableTranslatedAudio: settings?.enableTranslatedAudio ?? false,
      bws: {
        cli: settings?.bwsCliAvailable ?? false,
        token: settings?.bwsAccessTokenConfigured ?? false,
        project: settings?.bwsProjectIdConfigured ?? false,
      },
      transcriptCount: props.entries.length,
      hasPartial: !!props.hasPartial,
      partialLatencyMs: props.partialLatencyMs ?? null,
    };
    void navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
  };

  if (!props.open) return null;

  return (
    <aside
      id="lk-interpreter-panel"
      className="lk-interpreter-panel"
      aria-label="AI 翻譯與逐字稿面板"
    >
      <header className="lk-interpreter-panel__header">
        <div className="lk-interpreter-panel__title">
          <div className="lk-interpreter-panel__title-eyebrow">AI 控制面板</div>
          <div className="lk-interpreter-panel__title-main">即時口譯 / 逐字稿</div>
        </div>
        <button
          type="button"
          className="lk-interpreter-panel__close"
          aria-label="關閉 AI 控制面板"
          title="關閉 AI 控制面板"
          onClick={() => props.onClose()}
        >
          ×
        </button>
      </header>

      <div className="lk-interpreter-panel__body">
        <div className="lk-interpreter-panel__body-top">
          {(() => {
            const speakers = props.speakingNow ?? [];
            const hasSpeaking = speakers.length > 0;
            const speakingNames = hasSpeaking
              ? speakers
                  .slice(0, 4)
                  .map((p) => p.name || p.identity)
                  .join('、')
              : '';
            return (
              <div className="lk-interpreter-panel__body-sticky-head">
                <div
                  className={`lk-panel-speaking-summary${hasSpeaking ? '' : ' lk-panel-speaking-summary--idle'}`}
                  role="status"
                  aria-live="polite"
                >
                  <span
                    className={`lk-panel-speaking-summary__pulse${hasSpeaking ? '' : ' lk-panel-speaking-summary__pulse--idle'}`}
                    aria-hidden
                  />
                  <span className="lk-panel-speaking-summary__label">
                    {hasSpeaking ? '正在講話' : '目前無人交談'}
                  </span>
                  <span className="lk-panel-speaking-summary__names">
                    {hasSpeaking
                      ? `${speakingNames}${speakers.length > 4 ? ` 等 ${speakers.length} 人` : ''}`
                      : '等待開麥或 AI 口譯員連線'}
                  </span>
                </div>
              </div>
            );
          })()}

          <InterpreterBillingNotice
            isOwner={isOwner}
            agentStatus={agentStatus}
            onJumpToUsage={() => setActiveTab('usage')}
            estTwdDay={estTwdDay}
            enableSubtitles={subtitleEnabled}
            enableTranslatedAudio={audioEnabled}
          />

          {showRoomDeploymentSummary && (
            <InterpreterRoomDeploymentSummary
              fixedRoomName={fixedRoomName}
              agentTargetRoom={agentTarget}
            />
          )}

          <div className="lk-interpreter-panel__tabs-bleed">
            <div className="lk-interpreter-panel__tabs" role="tablist" aria-label="AI 控制面板分頁">
              {tabs.map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`lk-interpreter-tab-${t.id}`}
                    aria-selected={active}
                    aria-controls="lk-interpreter-tabpanel"
                    className={`lk-interpreter-panel__tab${active ? ' lk-interpreter-panel__tab--active' : ''}`}
                    onClick={() => setActiveTab(t.id)}
                  >
                    {t.label}
                    {t.badge && (
                      <span
                        className={`lk-interpreter-panel__tab-badge${
                          t.badge.tone === 'warn'
                            ? ' lk-interpreter-panel__tab-badge--warn'
                            : t.badge.tone === 'error'
                              ? ' lk-interpreter-panel__tab-badge--error'
                              : ''
                        }`}
                      >
                        {t.badge.text}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {settingsState.error && (
          <div style={{ paddingTop: 8 }}>
            <div className="lk-panel-banner lk-panel-banner--error">
              無法讀取設定：{settingsState.error}
            </div>
          </div>
        )}

        <div
          id="lk-interpreter-tabpanel"
          role="tabpanel"
          aria-labelledby={`lk-interpreter-tab-${activeTab}`}
          className="lk-interpreter-panel__tabpanel"
        >
          {activeTab === 'subtitles' && (
            <>
              <InterpreterListenLanguagePicker localParticipant={props.localParticipant} />
              {/* #103：我說的語言（speak）與我聽的語言（listen）分流；speak 用來告訴
                Translator Agent 把這位參與者的語音翻成相反方向。MVP zh-TW ↔ id-ID 雙向。 */}
              <InterpreterSpeakLanguagePicker localParticipant={props.localParticipant} />
              <div className="lk-interpreter-panel__status-grid">
                <StatusCard
                  label="OPENAI KEY"
                  value={keyValue}
                  detail={keyDetail}
                  hint={keyHint}
                  tone={keyTone}
                  action={
                    !settings?.openaiKeyConfigured && settings && isOwner
                      ? { label: '前往設定', onClick: () => setActiveTab('settings'), tone: 'warn' }
                      : undefined
                  }
                />
                <StatusCard
                  label="AGENT 狀態"
                  value={agentValue}
                  detail={agentDetail}
                  hint={agentHint}
                  tone={agentTone}
                  footer={
                    <AgentHealthFooter
                      lastSeenAt={props.agentLastSeenAt}
                      hasSignal={!agentMissing}
                    />
                  }
                />
                <StatusCard
                  label="字幕"
                  value={subtitleValue}
                  hint={subtitleHint}
                  tone={subtitleTone}
                  action={
                    settings && isOwner
                      ? subtitleEnabled
                        ? {
                            label: subtitleToggle.loading ? '停用中…' : '停用字幕',
                            onClick: () =>
                              void togglePref('enableSubtitles', false, subtitleToggle),
                            tone: 'info',
                          }
                        : {
                            label: subtitleToggle.loading ? '啟用中…' : '一鍵啟用字幕',
                            onClick: () => void togglePref('enableSubtitles', true, subtitleToggle),
                            tone: 'warn',
                          }
                      : undefined
                  }
                />
                <StatusCard
                  label="翻譯語音"
                  value={audioValue}
                  hint={audioHint}
                  tone={audioTone}
                  action={
                    settings && isOwner
                      ? audioEnabled
                        ? {
                            label: audioToggle.loading ? '停用中…' : '停用翻譯語音',
                            onClick: () =>
                              void togglePref('enableTranslatedAudio', false, audioToggle),
                            tone: 'info',
                          }
                        : {
                            label: audioToggle.loading ? '啟用中…' : '一鍵啟用翻譯語音',
                            onClick: () =>
                              void togglePref('enableTranslatedAudio', true, audioToggle),
                            tone: 'info',
                          }
                      : undefined
                  }
                />
              </div>

              {isOwner && <AgentControlPanel onAfterAction={() => void settingsState.refresh()} />}

              <div className="lk-interpreter-panel__quickbar">
                <button
                  type="button"
                  className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
                  onClick={() => settingsState.refresh()}
                  disabled={settingsState.loading}
                >
                  {settingsState.loading ? '更新中…' : '重新整理狀態'}
                </button>
                {props.onClearDisplay && isOwner && (
                  <button
                    type="button"
                    className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
                    onClick={() => props.onClearDisplay?.()}
                  >
                    清空字幕顯示
                  </button>
                )}
                <button
                  type="button"
                  className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
                  onClick={copyDiagnostics}
                >
                  複製診斷資訊
                </button>
              </div>

              {props.partialLatencyMs && props.partialLatencyMs > 4000 && (
                <div className="lk-panel-banner lk-panel-banner--info">
                  目前延遲偏高（{props.partialLatencyMs} ms），口譯體感可能落後。
                </div>
              )}
              <TranscriptList entries={props.entries} partialEntry={props.partialEntry} />
            </>
          )}
          {activeTab === 'text-translate' && props.publishLocalTextTranslation && (
            <InterpreterTextTranslator
              textEntries={props.textEntries ?? []}
              publishLocalTextTranslation={props.publishLocalTextTranslation}
              roomName={props.roomName ?? ''}
            />
          )}
          {activeTab === 'text-translate' && !props.publishLocalTextTranslation && (
            <div className="lk-panel-section">
              <div className="lk-panel-section__title">打字翻譯</div>
              <div className="lk-panel-section__subtitle">
                尚未連上 LiveKit 房間，請先加入房間後再使用打字翻譯。
              </div>
            </div>
          )}
          {activeTab === 'settings' && (
            <>
              <InterpreterSettingsForm
                settings={settings}
                loading={settingsState.loading}
                error={settingsState.error}
                onRefresh={() => void settingsState.refresh()}
              />
              <MicAudioConstraintsPanel />
            </>
          )}
          {activeTab === 'usage' && <InterpreterUsageSection allowManage={isOwner} />}
          {activeTab === 'glossary' && <InterpreterGlossarySection allowEdit={isOwner} />}
          {activeTab === 'transcripts' && props.roomName && (
            <InterpreterTranscriptsSection roomName={props.roomName} allowDelete={isOwner} />
          )}
          {activeTab === 'transcripts' && !props.roomName && (
            <div className="lk-panel-section">
              <div className="lk-panel-section__title">伺服器逐字稿</div>
              <div className="lk-panel-section__subtitle">尚未取得房名，請先加入房間。</div>
            </div>
          )}
          {activeTab === 'presence' && <MeetMembersTab />}
        </div>
      </div>

      <footer
        className="lk-interpreter-panel__footer"
        style={{ borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: 8 }}
      >
        <MeetVersionFooter style={{ fontSize: 10, color: 'var(--ip-color-text-faint)' }} />
      </footer>

      {isDev && (props.onDevSendFinal || props.onDevSendAgentStatus) && (
        <footer className="lk-interpreter-panel__footer">
          <span style={{ fontSize: 11, color: 'var(--ip-color-text-faint)' }}>開發測試：</span>
          {props.onDevSendFinal && (
            <button
              type="button"
              className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
              onClick={() => void props.onDevSendFinal?.()}
            >
              發送測試字幕
            </button>
          )}
          {props.onDevSendAgentStatus && (
            <button
              type="button"
              className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
              onClick={() => void props.onDevSendAgentStatus?.()}
            >
              發送 Agent 狀態
            </button>
          )}
        </footer>
      )}
    </aside>
  );
}
