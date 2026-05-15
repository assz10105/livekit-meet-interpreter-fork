'use client';

import * as React from 'react';

import {
  getListenLanguageFromParticipantMetadata,
  LISTEN_LANGUAGES,
  readStoredListenLanguage,
  type ListenLanguageCode,
  withListenLanguageInParticipantMetadata,
  writeStoredListenLanguage,
} from '@/lib/interpreter/listenLanguage';

export type InterpreterListenLanguageParticipant = {
  metadata?: string;
  setMetadata: (metadata: string) => Promise<void>;
};

export function InterpreterListenLanguagePicker(props: {
  localParticipant?: InterpreterListenLanguageParticipant | null;
}) {
  const initial = React.useMemo(() => {
    return props.localParticipant?.metadata
      ? getListenLanguageFromParticipantMetadata(props.localParticipant.metadata)
      : readStoredListenLanguage();
  }, [props.localParticipant?.metadata]);
  const [selected, setSelected] = React.useState<ListenLanguageCode>(initial);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSelected(initial);
  }, [initial]);

  const onChange = React.useCallback(
    async (next: ListenLanguageCode) => {
      setSelected(next);
      writeStoredListenLanguage(next);
      setError(null);
      if (!props.localParticipant) return;
      setSaving(true);
      try {
        await props.localParticipant.setMetadata(
          withListenLanguageInParticipantMetadata(props.localParticipant.metadata, next),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setSaving(false);
      }
    },
    [props.localParticipant],
  );

  return (
    <section className="lk-panel-section" data-testid="interpreter-listen-language-picker">
      <div className="lk-panel-section__title">個人收聽語言</div>
      <div className="lk-panel-field">
        <label className="lk-panel-field__label" htmlFor="lk-listen-language">
          收聽語言
        </label>
        <select
          id="lk-listen-language"
          className="lk-panel-input"
          value={selected}
          disabled={!props.localParticipant || saving}
          onChange={(e) => void onChange(e.target.value as ListenLanguageCode)}
        >
          {LISTEN_LANGUAGES.map((language) => (
            <option key={language.code} value={language.code}>
              {language.label}（{language.nativeLabel}）
            </option>
          ))}
        </select>
      </div>
      <div className="lk-panel-section__subtitle">
        Translator Agent 會依此語言輸出字幕與翻譯語音；目前第一階段先同步 metadata。
        {saving ? ' 正在同步…' : ''}
      </div>
      {error && <div className="lk-panel-banner lk-panel-banner--error">語言同步失敗：{error}</div>}
    </section>
  );
}
