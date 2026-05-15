'use client';

import * as React from 'react';
import { useSafeFetch, useSafeMutation } from '@/hooks/useSafeFetch';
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
import { AgentControlPanel } from '@/components/interpreter/AgentControlPanel';
import {
  InterpreterListenLanguagePicker,
  type InterpreterListenLanguageParticipant,
} from '@/components/interpreter/InterpreterListenLanguagePicker';
import { MeetMembersTab } from '@/components/meet/MeetMembersTab';
import { MeetVersionFooter } from '@/components/meet/MeetVersionFooter';
import { useMeetAuth } from '@/components/meet/MeetAuthContext';
import { TranscriptList } from '@/components/interpreter/TranscriptList';
import { InterpreterTextTranslator } from '@/components/interpreter/InterpreterTextTranslator';
import type { TextTranslationEntry, TranscriptEntry } from '@/lib/interpreter/types';
import type { PublishLocalTextTranslationInput } from '@/hooks/useInterpreterMessages';
import { useNowEverySecond } from '@/hooks/useNowEverySecond';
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
        <button type="button" className={`${buttonToneClass} lk-status-card__action`} onClick={props.action.onClick}>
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
}) {
  const meetAuth = useMeetAuth();
  const isOwner = meetAuth?.user.role === 'owner';
  const fixedRoomName = meetAuth?.defaultRoomName ?? props.roomName ?? '';
  const agentTarget = meetAuth?.agentTargetRoom ?? fixedRoomName;

  const [activeTab, setActiveTab] = React.useState<Tab>('subtitles');
  const settingsState = useSafeFetch<PublicSettings>('/api/interpreter/settings/public', {
    credentials: 'include',
  });
  const subtitleToggle = useSafeMutation();
  const audioToggle = useSafeMutation();

  const isDev = process.env.NODE_ENV === 'development';
  const liveCount = props.entries.length + (props.hasPartial ? 1 : 0);

  const settings = settingsState.data;
  const agentStatus = props.agentWireStatus;

  const togglePref = React.useCallback(
    async (
      key: PrefKey,
      next: boolean,
      mutation: ReturnType<typeof useSafeMutation>,
    ) => {
      if (!settings) return;
      const result = await mutation.run(
        async (signal) => {
          const res = await fetch('/api/interpreter/settings/preferences', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [key]: next }),
            signal,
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
        { successMessage: next ? '已啟用，狀態同步中…' : '已停用，狀態同步中…' },
      );
      if (result) await settingsState.refresh();
    },
    [settings, settingsState],
  );

  // 衍生 OpenAI Key 狀態（只描述 key 本身，不混入 Agent 連線）
  const keyTone: Tone = settings ? (settings.openaiKeyConfigured ? 'ok' : 'error') : 'info';
  const keyValue = settings
    ? settings.openaiKeyConfigured
      ? '已設定'
      : '未設定'
    : '載入中…';
  const keyDetail = settings?.openaiKeyConfigured
    ? settings.maskedOpenAIKey || ''
    : settings
      ? '未設定 OpenAI Key 將無法翻譯'
      : '';
  const keyHint = settings && !settings.openaiKeyConfigured
    ? '到「AI 設定」分頁輸入 sk- 開頭的 Key'
    : undefined;

  // Agent 狀態：只看 LiveKit data channel 是否收到 translator-agent 的訊號。
  // 與 OpenAI Key 是否設定**無關**——key 已存在不代表 agent 服務已啟動並加入房間。
  const keyConfigured = settings?.openaiKeyConfigured ?? false;
  const agentMissing =
    !agentStatus || agentStatus === 'disabled' || agentStatus === 'offline';
  const agentTone: Tone = getAgentTone(agentStatus);
  const agentValue = agentMissing
    ? keyConfigured
      ? 'AI 口譯員：等待 Agent 連線'
      : 'AI 口譯員：未設定（缺 OpenAI Key）'
    : getAgentDisplayLabel(agentStatus, props.agentStatusDetail);
  const agentDetail =
    agentStatus === 'listening' || agentStatus === 'translating' || agentStatus === 'speaking'
      ? `已收到 ${liveCount} 筆字幕事件`
      : agentStatus === 'connecting'
        ? '正在等待 Translator Agent 連線…'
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
  const audioTone: Tone = audioEnabled ? 'ok' : 'info';
  const audioValue = audioEnabled ? '已啟用' : '預設關閉';
  const audioHint = audioToggle.error
    ? `語音翻譯開關失敗：${audioToggle.error}`
    : audioToggle.info
      ? audioToggle.info
      : audioEnabled
        ? '可能與原音重疊，建議使用耳機'
        : isOwner
          ? '按右側按鈕直接啟用，Agent 連線後會發布翻譯音訊'
          : '翻譯語音由房主控制。';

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
              settings && !settings.openaiKeyConfigured ? { text: '!', tone: 'error' as const } : undefined,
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
                          onClick: () => void togglePref('enableSubtitles', false, subtitleToggle),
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
                          onClick: () => void togglePref('enableTranslatedAudio', false, audioToggle),
                          tone: 'info',
                        }
                      : {
                          label: audioToggle.loading ? '啟用中…' : '一鍵啟用翻譯語音',
                          onClick: () => void togglePref('enableTranslatedAudio', true, audioToggle),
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
            <TranscriptList entries={props.entries} />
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
          <InterpreterSettingsForm
            settings={settings}
            loading={settingsState.loading}
            error={settingsState.error}
            onRefresh={() => void settingsState.refresh()}
          />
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
