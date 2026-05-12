'use client';

import * as React from 'react';

type UsagePublic = {
  paused: boolean;
  pauseReason: string;
  dayMinutes: number;
  monthMinutes: number;
  dailyLimitMinutes: number;
  hourlyLimitMinutes: number;
  estUsdDay: number;
  estUsdMonth: number;
  estTwdDay: number;
  estTwdMonth: number;
  usdTwdRate: number;
  warn80Day: boolean;
  warn100Day: boolean;
  warn80Hour: boolean;
  remainingDayMinutes: number;
  note: string;
};

export function InterpreterUsageAndGlossary() {
  const [usage, setUsage] = React.useState<UsagePublic | null>(null);
  const [glossaryCsv, setGlossaryCsv] = React.useState('');
  const [glossaryJson, setGlossaryJson] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  const loadUsage = React.useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/interpreter/usage/public', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setUsage((await res.json()) as UsagePublic);
    } catch {
      setError('無法載入用量資訊');
    }
  }, []);

  const loadGlossary = React.useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/interpreter/glossary?format=json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setGlossaryJson(JSON.stringify(data, null, 2));
    } catch {
      setError('無法載入詞庫');
    }
  }, []);

  React.useEffect(() => {
    void loadUsage();
    void loadGlossary();
  }, [loadGlossary, loadUsage]);

  const pause = async (paused: boolean) => {
    setError(null);
    const res = await fetch('/api/interpreter/usage/pause', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused, reason: paused ? 'manual_ui' : undefined }),
    });
    if (!res.ok) setError('暫停／恢復失敗');
    else await loadUsage();
  };

  const devReset = async () => {
    setError(null);
    const res = await fetch('/api/interpreter/usage/dev-reset', { method: 'POST' });
    if (!res.ok) setError('dev reset 不可用或非開發模式');
    else await loadUsage();
  };

  const importGlossary = async () => {
    setError(null);
    const res = await fetch('/api/interpreter/glossary/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ importCsv: glossaryCsv, replace: false }),
    });
    if (!res.ok) setError('詞庫匯入失敗');
    else await loadGlossary();
  };

  const saveGlossaryJson = async () => {
    setError(null);
    try {
      const parsed = JSON.parse(glossaryJson) as { terms?: unknown };
      const res = await fetch('/api/interpreter/glossary/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ terms: parsed.terms }),
      });
      if (!res.ok) throw new Error('bad');
      await loadGlossary();
    } catch {
      setError('詞庫 JSON 儲存失敗（格式錯誤）');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
      {error && (
        <div role="alert" style={{ color: '#fecaca' }}>
          {error}
        </div>
      )}

      <section style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 10 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>用量與成本（估算）</div>
        {!usage ? (
          <div>載入中…</div>
        ) : (
          <div style={{ opacity: 0.9, lineHeight: 1.5 }}>
            <div>今日有效分鐘：{usage.dayMinutes}／上限 {usage.dailyLimitMinutes}</div>
            <div>本月累計分鐘：{usage.monthMinutes}</div>
            <div>
              估算 USD：今日 {usage.estUsdDay}／本月 {usage.estUsdMonth}；TWD：今日 {usage.estTwdDay}／本月 {usage.estTwdMonth}（匯率 {usage.usdTwdRate}）
            </div>
            <div>剩餘今日分鐘（估算）：{usage.remainingDayMinutes}</div>
            <div>狀態：{usage.paused ? `已暫停（${usage.pauseReason || '未知'}）` : '運作中'}</div>
            {usage.warn80Day && <div style={{ color: '#fde68a' }}>警告：已達每日上限約 80%。</div>}
            {usage.warn100Day && <div style={{ color: '#fecaca' }}>警告：已達或超過每日上限。</div>}
            <div style={{ fontSize: 11, opacity: 0.75, marginTop: 6 }}>{usage.note}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" className="lk-button lk-button-secondary" style={{ fontSize: 12 }} onClick={() => void loadUsage()}>
                重新整理
              </button>
              <button type="button" className="lk-button" style={{ fontSize: 12 }} onClick={() => void pause(true)} disabled={usage.paused}>
                暫停 Agent
              </button>
              <button type="button" className="lk-button" style={{ fontSize: 12 }} onClick={() => void pause(false)} disabled={!usage.paused}>
                恢復 Agent
              </button>
              {process.env.NODE_ENV === 'development' && (
                <button type="button" className="lk-button lk-button-secondary" style={{ fontSize: 12 }} onClick={() => void devReset()}>
                  dev 重置用量
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <section style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 10 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>詞庫（CSV 匯入）</div>
        <textarea
          value={glossaryCsv}
          onChange={(e) => setGlossaryCsv(e.target.value)}
          placeholder={"每行：原文,譯文 或 原文\\t譯文"}
          rows={4}
          style={{ width: '100%', padding: 8, borderRadius: 6, background: '#111827', color: '#fff', border: '1px solid #374151' }}
        />
        <button type="button" className="lk-button" style={{ fontSize: 12, marginTop: 6 }} onClick={() => void importGlossary()}>
          匯入到詞庫（追加）
        </button>
      </section>

      <section style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 10 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>詞庫 JSON（進階）</div>
        <textarea
          value={glossaryJson}
          onChange={(e) => setGlossaryJson(e.target.value)}
          rows={8}
          style={{ width: '100%', padding: 8, borderRadius: 6, background: '#111827', color: '#fff', border: '1px solid #374151', fontFamily: 'monospace', fontSize: 11 }}
        />
        <button type="button" className="lk-button lk-button-secondary" style={{ fontSize: 12, marginTop: 6 }} onClick={() => void saveGlossaryJson()}>
          儲存 JSON
        </button>
      </section>
    </div>
  );
}
