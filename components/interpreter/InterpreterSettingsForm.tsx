'use client';

import * as React from 'react';
import { useSafeFetch, useSafeMutation } from '@/hooks/useSafeFetch';

export type PublicSettings = {
  bwsCliAvailable: boolean;
  bwsAccessTokenConfigured: boolean;
  bwsProjectIdConfigured: boolean;
  openaiKeyConfigured: boolean;
  maskedOpenAIKey: string;
  realtimeModel: string;
  realtimeModelFallback: string;
  enableSubtitles: boolean;
  enableTranslatedAudio: boolean;
  dailyLimit: number;
  hourlyLimit: number;
  usdTwdRate: number;
};

export function InterpreterSettingsForm(props: {
  settings: PublicSettings | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const [keyInput, setKeyInput] = React.useState('');
  const [draft, setDraft] = React.useState<PublicSettings | null>(props.settings);
  const saveKey = useSafeMutation();
  const clearKey = useSafeMutation();
  const testKey = useSafeMutation();
  const savePrefs = useSafeMutation();

  React.useEffect(() => {
    setDraft(props.settings);
  }, [props.settings]);

  const apiCall = React.useCallback(
    async (input: RequestInfo | URL, init: RequestInit & { signal: AbortSignal }) => {
      const res = await fetch(input, init);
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
    [],
  );

  const onSaveKey = async () => {
    if (!keyInput.trim()) {
      saveKey.run(async () => {
        throw new Error('請輸入 OpenAI API Key');
      });
      return;
    }
    const result = await saveKey.run(
      (signal) =>
        apiCall('/api/interpreter/settings/openai-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ openaiApiKey: keyInput.trim() }),
          signal,
        }),
      { successMessage: 'OpenAI Key 已儲存' },
    );
    if (result) {
      setKeyInput('');
      props.onRefresh();
    }
  };

  const onClearKey = async () => {
    const result = await clearKey.run(
      (signal) => apiCall('/api/interpreter/settings/openai-key', { method: 'DELETE', signal }),
      { successMessage: 'OpenAI Key 已清除' },
    );
    if (result) props.onRefresh();
  };

  const onTestKey = async () => {
    await testKey.run(async (signal) => {
      const res = await fetch('/api/interpreter/settings/test-openai-key', {
        method: 'POST',
        signal,
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? '連線測試失敗（key 未設定或無效）');
      }
      return data;
    }, { successMessage: 'OpenAI API 連線測試成功' });
  };

  const onSavePrefs = async () => {
    if (!draft) return;
    const result = await savePrefs.run(
      (signal) =>
        apiCall('/api/interpreter/settings/preferences', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            realtimeModel: draft.realtimeModel,
            realtimeModelFallback: draft.realtimeModelFallback,
            enableSubtitles: draft.enableSubtitles,
            enableTranslatedAudio: draft.enableTranslatedAudio,
            dailyOpenAiAudioMinutesLimit: draft.dailyLimit,
            hourlyOpenAiAudioMinutesLimit: draft.hourlyLimit,
            usdTwdRate: draft.usdTwdRate,
          }),
          signal,
        }),
      { successMessage: '偏好設定已儲存' },
    );
    if (result) props.onRefresh();
  };

  if (props.loading && !draft) {
    return (
      <div className="lk-panel-section">
        <div className="lk-panel-section__title">設定</div>
        <div className="lk-panel-section__subtitle">載入中…</div>
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="lk-panel-section">
        <div className="lk-panel-section__title">設定</div>
        {props.error ? (
          <div className="lk-panel-banner lk-panel-banner--error">{props.error}</div>
        ) : (
          <div className="lk-panel-section__subtitle">尚未取得設定。</div>
        )}
        <button type="button" className="lk-3d-button lk-3d-button--ghost" onClick={props.onRefresh}>
          重新載入設定
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="lk-panel-section">
        <div className="lk-panel-section__title">
          OpenAI API Key
          <span className="lk-panel-section__subtitle">
            {draft.openaiKeyConfigured ? `已設定 ${draft.maskedOpenAIKey || ''}` : '尚未設定'}
          </span>
        </div>
        {props.error && <div className="lk-panel-banner lk-panel-banner--error">{props.error}</div>}
        {(saveKey.error || clearKey.error || testKey.error) && (
          <div className="lk-panel-banner lk-panel-banner--error">
            {saveKey.error ?? clearKey.error ?? testKey.error}
          </div>
        )}
        {(saveKey.info || clearKey.info || testKey.info) && (
          <div className="lk-panel-banner lk-panel-banner--ok">
            {saveKey.info ?? clearKey.info ?? testKey.info}
          </div>
        )}
        <div className="lk-panel-field">
          <label className="lk-panel-field__label" htmlFor="lk-openai-key">
            新的 OpenAI Key（僅儲存於伺服器端，前端不會回傳值）
          </label>
          <input
            id="lk-openai-key"
            type="password"
            autoComplete="off"
            className="lk-panel-input"
            placeholder="sk-…"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="lk-3d-button lk-3d-button--primary lk-3d-button--small"
            onClick={() => void onSaveKey()}
            disabled={saveKey.loading}
          >
            {saveKey.loading ? '儲存中…' : '儲存 Key'}
          </button>
          <button
            type="button"
            className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
            onClick={() => void onClearKey()}
            disabled={clearKey.loading || !draft.openaiKeyConfigured}
          >
            {clearKey.loading ? '清除中…' : '清除 Key'}
          </button>
          <button
            type="button"
            className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
            onClick={() => void onTestKey()}
            disabled={testKey.loading || !draft.openaiKeyConfigured}
          >
            {testKey.loading ? '測試中…' : '測試連線'}
          </button>
        </div>
      </section>

      <section className="lk-panel-section">
        <div className="lk-panel-section__title">Bitwarden / BWS（僅顯示狀態）</div>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6 }}>
          <li>
            bws CLI：
            <strong style={{ color: draft.bwsCliAvailable ? '#86efac' : '#fde68a' }}>
              {draft.bwsCliAvailable ? '可用' : '未安裝'}
            </strong>
          </li>
          <li>
            BWS_ACCESS_TOKEN：
            <strong style={{ color: draft.bwsAccessTokenConfigured ? '#86efac' : '#fde68a' }}>
              {draft.bwsAccessTokenConfigured ? '已設定' : '未設定'}
            </strong>
          </li>
          <li>
            BWS_PROJECT_ID：
            <strong style={{ color: draft.bwsProjectIdConfigured ? '#86efac' : '#fde68a' }}>
              {draft.bwsProjectIdConfigured ? '已設定' : '未設定'}
            </strong>
          </li>
        </ul>
        <div className="lk-panel-section__subtitle">
          建議由部署流程注入 <code>OPENAI_API_KEY</code>；本機可用上方表單暫存於 lab{' '}
          <code>data/settings/secrets.json</code>。
        </div>
      </section>

      <section className="lk-panel-section">
        <div className="lk-panel-section__title">模型與偏好</div>
        {savePrefs.error && <div className="lk-panel-banner lk-panel-banner--error">{savePrefs.error}</div>}
        {savePrefs.info && <div className="lk-panel-banner lk-panel-banner--ok">{savePrefs.info}</div>}
        <div className="lk-panel-field">
          <label className="lk-panel-field__label" htmlFor="lk-realtime-model">
            Realtime Model
          </label>
          <input
            id="lk-realtime-model"
            className="lk-panel-input"
            value={draft.realtimeModel}
            onChange={(e) => setDraft({ ...draft, realtimeModel: e.target.value })}
          />
        </div>
        <div className="lk-panel-field">
          <label className="lk-panel-field__label" htmlFor="lk-realtime-fallback">
            Fallback Model
          </label>
          <input
            id="lk-realtime-fallback"
            className="lk-panel-input"
            value={draft.realtimeModelFallback}
            onChange={(e) => setDraft({ ...draft, realtimeModelFallback: e.target.value })}
          />
        </div>
        <label className="lk-panel-checkbox">
          <input
            type="checkbox"
            checked={draft.enableSubtitles}
            onChange={(e) => setDraft({ ...draft, enableSubtitles: e.target.checked })}
          />
          啟用字幕
        </label>
        <label className="lk-panel-checkbox">
          <input
            type="checkbox"
            checked={draft.enableTranslatedAudio}
            onChange={(e) => setDraft({ ...draft, enableTranslatedAudio: e.target.checked })}
          />
          啟用語音翻譯（預設關閉）
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
          <div className="lk-panel-field">
            <label className="lk-panel-field__label" htmlFor="lk-daily-limit">
              每日音訊分鐘上限
            </label>
            <input
              id="lk-daily-limit"
              type="number"
              className="lk-panel-input"
              value={draft.dailyLimit}
              onChange={(e) => setDraft({ ...draft, dailyLimit: Number(e.target.value) })}
            />
          </div>
          <div className="lk-panel-field">
            <label className="lk-panel-field__label" htmlFor="lk-hourly-limit">
              每小時音訊分鐘上限
            </label>
            <input
              id="lk-hourly-limit"
              type="number"
              className="lk-panel-input"
              value={draft.hourlyLimit}
              onChange={(e) => setDraft({ ...draft, hourlyLimit: Number(e.target.value) })}
            />
          </div>
          <div className="lk-panel-field" style={{ gridColumn: '1 / -1' }}>
            <label className="lk-panel-field__label" htmlFor="lk-usdtwd">
              USD/TWD 匯率
            </label>
            <input
              id="lk-usdtwd"
              type="number"
              className="lk-panel-input"
              value={draft.usdTwdRate}
              onChange={(e) => setDraft({ ...draft, usdTwdRate: Number(e.target.value) })}
            />
          </div>
        </div>
        <button
          type="button"
          className="lk-3d-button lk-3d-button--primary"
          onClick={() => void onSavePrefs()}
          disabled={savePrefs.loading}
        >
          {savePrefs.loading ? '儲存中…' : '儲存偏好設定'}
        </button>
      </section>
    </div>
  );
}
