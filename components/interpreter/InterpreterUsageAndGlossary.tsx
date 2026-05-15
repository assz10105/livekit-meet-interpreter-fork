'use client';

import * as React from 'react';

import { PollingAutoRefreshCheckbox, PollingMetaRow } from '@/components/interpreter/PollingMetaRow';
import { useSafeFetch, useSafeMutation, useSafePolling } from '@/hooks/useSafeFetch';

export type UsagePublic = {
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

const USAGE_POLL_INTERVAL_MS = 15_000;
const USAGE_POLL_BACKOFF_MAX_MS = 5 * 60_000;

export function InterpreterUsageSection(props: { allowManage?: boolean }) {
  const allowManage = Boolean(props.allowManage);
  const pause = useSafeMutation();
  const devReset = useSafeMutation();
  const usageState = useSafePolling<UsagePublic>('/api/interpreter/usage/public', {
    intervalMs: USAGE_POLL_INTERVAL_MS,
    backoff: { factor: 2, maxMs: USAGE_POLL_BACKOFF_MAX_MS },
    pauseWhile: pause.loading || devReset.loading,
  });

  const onPause = async (paused: boolean) => {
    const ok = await pause.run(
      async (signal) => {
        const res = await fetch('/api/interpreter/usage/pause', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paused, reason: paused ? 'manual_ui' : undefined }),
          signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res;
      },
      { successMessage: paused ? '已暫停 Agent' : '已恢復 Agent' },
    );
    if (ok) await usageState.refresh();
  };

  const onDevReset = async () => {
    const ok = await devReset.run(
      async (signal) => {
        const res = await fetch('/api/interpreter/usage/dev-reset', { method: 'POST', signal });
        if (!res.ok) throw new Error('dev reset 不可用或非開發模式');
        return res;
      },
      { successMessage: '已重置今日用量（開發模式）' },
    );
    if (ok) await usageState.refresh();
  };

  const usage = usageState.data;

  const usagePollInterval = usageState.effectiveIntervalMs ?? USAGE_POLL_INTERVAL_MS;

  return (
    <section className="lk-panel-section">
      <div className="lk-panel-section__title">
        用量與成本（估算）
        <button
          type="button"
          className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
          onClick={() => void usageState.refresh()}
          disabled={usageState.loading}
        >
          {usageState.loading ? '更新中…' : '重新整理'}
        </button>
      </div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 10,
          marginTop: 6,
          justifyContent: 'flex-end',
        }}
      >
        <PollingAutoRefreshCheckbox
          testIdPrefix="usage-polling"
          enabled={usageState.enabled}
          setEnabled={usageState.setEnabled}
          effectiveIntervalMs={usagePollInterval}
          consecutiveErrors={usageState.consecutiveErrors}
          disabled={pause.loading || devReset.loading}
        />
      </div>
      <PollingMetaRow
        testIdPrefix="usage-polling"
        fetchedAt={usageState.fetchedAt}
        nextPollAt={usageState.nextPollAt}
        enabled={usageState.enabled}
        consecutiveErrors={usageState.consecutiveErrors}
      />
      {usageState.error && (
        <div className="lk-panel-banner lk-panel-banner--error">{usageState.error}</div>
      )}
      {!allowManage && (
        <div className="lk-panel-banner lk-panel-banner--info">暫停／恢復 Agent 與 dev 重置僅限房主。</div>
      )}
      {pause.error && <div className="lk-panel-banner lk-panel-banner--error">{pause.error}</div>}
      {pause.info && <div className="lk-panel-banner lk-panel-banner--ok">{pause.info}</div>}
      {!usage ? (
        <div className="lk-panel-section__subtitle">{usageState.loading ? '載入中…' : '尚無資料'}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          <div>
            今日有效分鐘：<strong>{usage.dayMinutes}</strong> ／ 上限 {usage.dailyLimitMinutes}
          </div>
          <div>
            本月累計分鐘：<strong>{usage.monthMinutes}</strong>
          </div>
          <div>
            估算 USD：今日 {usage.estUsdDay} ／ 本月 {usage.estUsdMonth}；TWD：今日 {usage.estTwdDay} ／ 本月{' '}
            {usage.estTwdMonth}（匯率 {usage.usdTwdRate}）
          </div>
          <div>剩餘今日分鐘（估算）：{usage.remainingDayMinutes}</div>
          <div>
            狀態：
            <strong style={{ color: usage.paused ? '#fde68a' : '#86efac' }}>
              {usage.paused ? `已暫停（${usage.pauseReason || '未知'}）` : '運作中'}
            </strong>
          </div>
          {usage.warn80Day && (
            <div className="lk-panel-banner lk-panel-banner--info">已達每日上限約 80%。</div>
          )}
          {usage.warn100Day && (
            <div className="lk-panel-banner lk-panel-banner--error">已達或超過每日上限。</div>
          )}
          {usage.note && (
            <div className="lk-panel-section__subtitle" style={{ fontSize: 11 }}>
              {usage.note}
            </div>
          )}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
        {allowManage && (
          <>
        <button
          type="button"
          className="lk-3d-button lk-3d-button--warn lk-3d-button--small"
          onClick={() => void onPause(true)}
          disabled={pause.loading || (usage?.paused ?? true)}
        >
          {pause.loading ? '處理中…' : '暫停 Agent'}
        </button>
        <button
          type="button"
          className="lk-3d-button lk-3d-button--success lk-3d-button--small"
          onClick={() => void onPause(false)}
          disabled={pause.loading || !(usage?.paused ?? false)}
        >
          {pause.loading ? '處理中…' : '恢復 Agent'}
        </button>
        {process.env.NODE_ENV === 'development' && (
          <button
            type="button"
            className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
            onClick={() => void onDevReset()}
            disabled={devReset.loading}
          >
            {devReset.loading ? '處理中…' : 'dev 重置用量'}
          </button>
        )}
          </>
        )}
      </div>
    </section>
  );
}

export function InterpreterGlossarySection(props: { allowEdit?: boolean }) {
  const allowEdit = Boolean(props.allowEdit);
  const glossaryState = useSafeFetch<{ terms?: unknown }>('/api/interpreter/glossary?format=json');
  const [csvDraft, setCsvDraft] = React.useState('');
  const [jsonDraft, setJsonDraft] = React.useState('');
  const importGlossary = useSafeMutation();
  const saveJson = useSafeMutation();

  React.useEffect(() => {
    if (glossaryState.data) {
      try {
        setJsonDraft(JSON.stringify(glossaryState.data, null, 2));
      } catch {
        setJsonDraft('');
      }
    }
  }, [glossaryState.data]);

  const onImportCsv = async () => {
    const ok = await importGlossary.run(
      async (signal) => {
        const res = await fetch('/api/interpreter/glossary/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ importCsv: csvDraft, replace: false }),
          signal,
        });
        if (!res.ok) throw new Error('詞庫匯入失敗');
        return res;
      },
      { successMessage: '詞庫匯入完成' },
    );
    if (ok) {
      setCsvDraft('');
      await glossaryState.refresh();
    }
  };

  const onSaveJson = async () => {
    const ok = await saveJson.run(
      async (signal) => {
        let parsed: { terms?: unknown };
        try {
          parsed = JSON.parse(jsonDraft) as { terms?: unknown };
        } catch {
          throw new Error('JSON 格式錯誤，請檢查');
        }
        const res = await fetch('/api/interpreter/glossary/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ terms: parsed.terms }),
          signal,
        });
        if (!res.ok) throw new Error('詞庫 JSON 儲存失敗');
        return res;
      },
      { successMessage: '詞庫 JSON 已儲存' },
    );
    if (ok) await glossaryState.refresh();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {!allowEdit && (
        <div className="lk-panel-banner lk-panel-banner--info">詞庫匯入與 JSON 儲存僅限房主；你可檢視目前詞庫內容。</div>
      )}
      <section className="lk-panel-section">
        <div className="lk-panel-section__title">
          詞庫 CSV 匯入
          <button
            type="button"
            className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
            onClick={() => void glossaryState.refresh()}
            disabled={glossaryState.loading}
          >
            {glossaryState.loading ? '更新中…' : '重新讀取'}
          </button>
        </div>
        {glossaryState.error && (
          <div className="lk-panel-banner lk-panel-banner--error">{glossaryState.error}</div>
        )}
        {importGlossary.error && (
          <div className="lk-panel-banner lk-panel-banner--error">{importGlossary.error}</div>
        )}
        {importGlossary.info && (
          <div className="lk-panel-banner lk-panel-banner--ok">{importGlossary.info}</div>
        )}
        <textarea
          value={csvDraft}
          onChange={(e) => setCsvDraft(e.target.value)}
          placeholder={'每行：原文,譯文 或 原文\\t譯文'}
          rows={4}
          className="lk-panel-textarea"
          readOnly={!allowEdit}
        />
        <button
          type="button"
          className="lk-3d-button lk-3d-button--primary lk-3d-button--small"
          onClick={() => void onImportCsv()}
          disabled={importGlossary.loading || !csvDraft.trim() || !allowEdit}
        >
          {importGlossary.loading ? '匯入中…' : '匯入到詞庫（追加）'}
        </button>
      </section>

      <section className="lk-panel-section">
        <div className="lk-panel-section__title">詞庫 JSON（進階）</div>
        {saveJson.error && <div className="lk-panel-banner lk-panel-banner--error">{saveJson.error}</div>}
        {saveJson.info && <div className="lk-panel-banner lk-panel-banner--ok">{saveJson.info}</div>}
        <textarea
          value={jsonDraft}
          onChange={(e) => setJsonDraft(e.target.value)}
          rows={8}
          className="lk-panel-textarea"
          readOnly={!allowEdit}
        />
        <button
          type="button"
          className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
          onClick={() => void onSaveJson()}
          disabled={saveJson.loading || !jsonDraft.trim() || !allowEdit}
        >
          {saveJson.loading ? '儲存中…' : '儲存 JSON'}
        </button>
      </section>
    </div>
  );
}
