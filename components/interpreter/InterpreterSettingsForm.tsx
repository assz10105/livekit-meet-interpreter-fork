'use client';

import * as React from 'react';

type PublicSettings = {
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

export function InterpreterSettingsForm() {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const [pub, setPub] = React.useState<PublicSettings | null>(null);
  const [keyInput, setKeyInput] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/interpreter/settings/public', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as PublicSettings;
      setPub(data);
    } catch {
      setError('無法載入設定');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const saveKey = async () => {
    setError(null);
    if (!keyInput.trim()) {
      setError('請輸入 OpenAI API Key');
      return;
    }
    const res = await fetch('/api/interpreter/settings/openai-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ openaiApiKey: keyInput.trim() }),
    });
    if (!res.ok) {
      setError('儲存失敗');
      return;
    }
    setKeyInput('');
    await load();
  };

  const clearKey = async () => {
    setError(null);
    const res = await fetch('/api/interpreter/settings/openai-key', { method: 'DELETE' });
    if (!res.ok) {
      setError('清除失敗');
      return;
    }
    await load();
  };

  const testKey = async () => {
    setError(null);
    const res = await fetch('/api/interpreter/settings/test-openai-key', { method: 'POST' });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      setError('連線測試失敗（key 未設定或無效）');
      return;
    }
    setError(null);
    setInfo('OpenAI API 連線測試成功');
  };

  const savePrefs = async () => {
    if (!pub) return;
    setError(null);
    const res = await fetch('/api/interpreter/settings/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        realtimeModel: pub.realtimeModel,
        realtimeModelFallback: pub.realtimeModelFallback,
        enableSubtitles: pub.enableSubtitles,
        enableTranslatedAudio: pub.enableTranslatedAudio,
        dailyOpenAiAudioMinutesLimit: pub.dailyLimit,
        hourlyOpenAiAudioMinutesLimit: pub.hourlyLimit,
        usdTwdRate: pub.usdTwdRate,
      }),
    });
    if (!res.ok) setError('偏好設定儲存失敗');
    else await load();
  };

  if (loading || !pub) {
    return <div style={{ padding: 12, fontSize: 13 }}>載入設定中…</div>;
  }

  return (
    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
      {error && (
        <div role="alert" style={{ color: '#fecaca' }}>
          {error}
        </div>
      )}
      {info && (
        <div style={{ color: '#bbf7d0' }} role="status">
          {info}
        </div>
      )}
      <div style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 10 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Bitwarden / BWS（僅狀態）</div>
        <ul style={{ margin: 0, paddingLeft: 18, opacity: 0.9 }}>
          <li>bws CLI 可用：{pub.bwsCliAvailable ? '是' : '否'}</li>
          <li>BWS_ACCESS_TOKEN 已設定：{pub.bwsAccessTokenConfigured ? '是' : '否'}</li>
          <li>BWS_PROJECT_ID 已設定：{pub.bwsProjectIdConfigured ? '是' : '否'}</li>
        </ul>
        <p style={{ margin: '8px 0 0', fontSize: 12, opacity: 0.75 }}>
          建議由部署流程注入 <code>OPENAI_API_KEY</code>；本機可用 UI 儲存至 lab <code>data/settings/secrets.json</code>（已 gitignore）。
        </p>
      </div>

      <div>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>OpenAI API Key</div>
        <div style={{ opacity: 0.85, marginBottom: 6 }}>
          已設定：{pub.openaiKeyConfigured ? '是' : '否'}
          {pub.maskedOpenAIKey ? `（${pub.maskedOpenAIKey}）` : ''}
        </div>
        <input
          type="password"
          autoComplete="off"
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
          placeholder="sk-…（僅儲存於伺服器端）"
          style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #374151', background: '#111827', color: '#fff' }}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" className="lk-button" onClick={() => void saveKey()}>
            儲存 Key
          </button>
          <button type="button" className="lk-button lk-button-secondary" onClick={() => void clearKey()}>
            清除 Key
          </button>
          <button type="button" className="lk-button lk-button-secondary" onClick={() => void testKey()}>
            測試連線
          </button>
        </div>
      </div>

      <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 10 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>模型與偏好</div>
        <label style={{ display: 'block', marginBottom: 6 }}>
          Realtime Model
          <input
            value={pub.realtimeModel}
            onChange={(e) => setPub({ ...pub, realtimeModel: e.target.value })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: 6 }}
          />
        </label>
        <label style={{ display: 'block', marginBottom: 6 }}>
          Fallback Model
          <input
            value={pub.realtimeModelFallback}
            onChange={(e) => setPub({ ...pub, realtimeModelFallback: e.target.value })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: 6 }}
          />
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
          <input
            type="checkbox"
            checked={pub.enableSubtitles}
            onChange={(e) => setPub({ ...pub, enableSubtitles: e.target.checked })}
          />
          啟用字幕
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
          <input
            type="checkbox"
            checked={pub.enableTranslatedAudio}
            onChange={(e) => setPub({ ...pub, enableTranslatedAudio: e.target.checked })}
          />
          啟用語音翻譯（預設關閉）
        </label>
        <label style={{ display: 'block', marginBottom: 6 }}>
          每日音訊分鐘上限
          <input
            type="number"
            value={pub.dailyLimit}
            onChange={(e) => setPub({ ...pub, dailyLimit: Number(e.target.value) })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: 6 }}
          />
        </label>
        <label style={{ display: 'block', marginBottom: 6 }}>
          每小時音訊分鐘上限
          <input
            type="number"
            value={pub.hourlyLimit}
            onChange={(e) => setPub({ ...pub, hourlyLimit: Number(e.target.value) })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: 6 }}
          />
        </label>
        <label style={{ display: 'block', marginBottom: 6 }}>
          USD/TWD 匯率
          <input
            type="number"
            value={pub.usdTwdRate}
            onChange={(e) => setPub({ ...pub, usdTwdRate: Number(e.target.value) })}
            style={{ display: 'block', width: '100%', marginTop: 4, padding: 6 }}
          />
        </label>
        <button type="button" className="lk-button" onClick={() => void savePrefs()}>
          儲存偏好設定
        </button>
      </div>
    </div>
  );
}
