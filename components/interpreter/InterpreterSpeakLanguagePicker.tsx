'use client';

import * as React from 'react';

import {
  getSpeakLanguageFromParticipantMetadata,
  LISTEN_LANGUAGES,
  readStoredSpeakLanguage,
  type ListenLanguageCode,
  withSpeakLanguageInParticipantMetadata,
  writeStoredSpeakLanguage,
} from '@/lib/interpreter/listenLanguage';

/**
 * #103：「我說的語言」picker。
 *
 * 與 {@link InterpreterListenLanguagePicker} 對稱：listen 決定字幕顯示語言，
 * speak 決定 Translator Agent 把這位 participant 的語音翻成哪一種目標語言
 * （`zh-TW` ↔ `id-ID` 雙向）。MVP 範圍內共用同一份語言白名單。
 */
export type InterpreterSpeakLanguageParticipant = {
  metadata?: string;
  setMetadata: (metadata: string) => Promise<void>;
};

export function InterpreterSpeakLanguagePicker(props: {
  localParticipant?: InterpreterSpeakLanguageParticipant | null;
}) {
  const initial = React.useMemo(() => {
    return props.localParticipant?.metadata
      ? getSpeakLanguageFromParticipantMetadata(props.localParticipant.metadata)
      : readStoredSpeakLanguage();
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
      writeStoredSpeakLanguage(next);
      setError(null);
      if (!props.localParticipant) return;
      setSaving(true);
      try {
        await props.localParticipant.setMetadata(
          withSpeakLanguageInParticipantMetadata(props.localParticipant.metadata, next),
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
    <section className="lk-panel-section" data-testid="interpreter-speak-language-picker">
      <div className="lk-panel-section__title">我說的語言</div>
      <div className="lk-panel-field">
        <label className="lk-panel-field__label" htmlFor="lk-speak-language">
          我說的語言
        </label>
        <select
          id="lk-speak-language"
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
        Translator Agent 會把這位參與者的語音翻成「相反方向」的語言（MVP 支援 中文 ↔ 印尼文 雙向）。
        {saving ? ' 正在同步…' : ''}
      </div>
      {error && <div className="lk-panel-banner lk-panel-banner--error">語言同步失敗：{error}</div>}
    </section>
  );
}
