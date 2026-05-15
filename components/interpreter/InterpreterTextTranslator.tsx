'use client';

import * as React from 'react';
import { useChat, useLocalParticipant } from '@livekit/components-react';

import type { TextTranslationEntry } from '@/lib/interpreter/types';
import {
  INTERPRETER_TEXT_SOURCE_MAX_LENGTH,
  type InterpreterTextSourceLanguage,
  type InterpreterTextTargetLanguage,
} from '@/lib/interpreter/messages';
import type { PublishLocalTextTranslationInput } from '@/hooks/useInterpreterMessages';

type Direction = 'zh-to-id' | 'id-to-zh' | 'auto';

type DirectionOption = {
  value: Direction;
  label: string;
  sourceLanguage: InterpreterTextSourceLanguage;
  targetLanguage: InterpreterTextTargetLanguage | 'auto';
};

const DIRECTIONS: readonly DirectionOption[] = [
  { value: 'zh-to-id', label: '中文 → 印尼文', sourceLanguage: 'zh-TW', targetLanguage: 'id-ID' },
  { value: 'id-to-zh', label: '印尼文 → 中文', sourceLanguage: 'id-ID', targetLanguage: 'zh-TW' },
  { value: 'auto', label: '自動偵測', sourceLanguage: 'auto', targetLanguage: 'auto' },
];

type ServerSuccessResponse = {
  translatedText: string;
  detectedSourceLanguage: 'zh-TW' | 'id-ID';
  latencyMs: number;
};

type ServerErrorResponse = { error?: string };

const ERROR_LABEL: Record<string, string> = {
  openai_key_missing: '尚未設定 OpenAI Key（請房主到「AI 設定」設定）',
  openai_error: 'OpenAI 服務暫時無法回應，請稍後再試',
  invalid_source_text: '輸入內容為空或超過 500 字元',
  invalid_target_language: '不支援的目標語言',
  invalid_source_language: '不支援的來源語言',
  invalid_json: '送出格式錯誤',
  invalid_body: '送出格式錯誤',
  daily_limit_exceeded: '今天的打字翻譯次數已達上限，請稍後再試',
  unauthorized: '請重新登入後再試',
};

function formatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('zh-TW', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function pickTargetForResult(
  direction: Direction,
  detected: 'zh-TW' | 'id-ID',
): InterpreterTextTargetLanguage {
  if (direction === 'zh-to-id') return 'id-ID';
  if (direction === 'id-to-zh') return 'zh-TW';
  return detected === 'zh-TW' ? 'id-ID' : 'zh-TW';
}

function buildChatLine(translatedText: string, sourceText: string): string {
  return `[翻譯] ${translatedText}（原文：${sourceText}）`;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `text-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function InterpreterTextTranslator(props: {
  textEntries: TextTranslationEntry[];
  publishLocalTextTranslation: (input: PublishLocalTextTranslationInput) => Promise<void>;
  roomName: string;
}) {
  const [direction, setDirection] = React.useState<Direction>('zh-to-id');
  const [draft, setDraft] = React.useState('');
  const [syncToChat, setSyncToChat] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const { send } = useChat();
  const { localParticipant } = useLocalParticipant();

  const trimmed = draft.trim();
  const canSubmit = trimmed.length > 0 && trimmed.length <= INTERPRETER_TEXT_SOURCE_MAX_LENGTH && !submitting;

  const onSubmit = React.useCallback(async () => {
    if (!canSubmit) return;
    const text = trimmed;
    const directionMeta = DIRECTIONS.find((d) => d.value === direction)!;
    setSubmitting(true);
    setError(null);

    let response: Response;
    try {
      response = await fetch('/api/interpreter/text-translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceText: text,
          targetLanguage: directionMeta.targetLanguage === 'auto' ? 'id-ID' : directionMeta.targetLanguage,
          sourceLanguage: directionMeta.sourceLanguage,
          roomId: props.roomName || undefined,
        }),
      });
    } catch {
      setSubmitting(false);
      setError('翻譯失敗：無法連線到伺服器');
      return;
    }

    if (!response.ok) {
      let code = `http_${response.status}`;
      try {
        const body = (await response.json()) as ServerErrorResponse;
        if (body?.error) code = body.error;
      } catch {
        /* ignore */
      }
      const label = ERROR_LABEL[code] || '請稍後再試';
      setError(`翻譯失敗：${label}（${code}）`);
      setSubmitting(false);
      return;
    }

    let result: ServerSuccessResponse;
    try {
      result = (await response.json()) as ServerSuccessResponse;
    } catch {
      setError('翻譯失敗：伺服器回應無法解析');
      setSubmitting(false);
      return;
    }

    const detected: 'zh-TW' | 'id-ID' = result.detectedSourceLanguage;
    const finalTarget = pickTargetForResult(direction, detected);

    try {
      await props.publishLocalTextTranslation({
        id: generateId(),
        sourceLanguage: directionMeta.sourceLanguage,
        targetLanguage: finalTarget,
        detectedSourceLanguage: detected,
        sourceText: text,
        translatedText: result.translatedText,
        latencyMs: result.latencyMs,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('[text-translate] publishLocalTextTranslation 失敗', err);
    }

    if (syncToChat) {
      try {
        await send(buildChatLine(result.translatedText, text));
      } catch (err) {
        console.warn('[text-translate] 同步聊天室失敗', err);
      }
    }

    setDraft('');
    setSubmitting(false);
  }, [canSubmit, direction, props, send, syncToChat, trimmed]);

  const onKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        void onSubmit();
      }
    },
    [onSubmit],
  );

  const localIdentity = localParticipant?.identity ?? '';
  const localName = localParticipant?.name?.trim() || localIdentity;

  return (
    <div className="lk-interpreter-text-translator">
      <div className="lk-panel-section">
        <div className="lk-panel-section__title">打字翻譯</div>
        <div className="lk-panel-section__subtitle">
          中文 ↔ 印尼文，伺服器端走 OpenAI；不會把 API Key 送到瀏覽器。最長 500 字。
        </div>

        <fieldset className="lk-text-translate-direction" aria-label="翻譯方向">
          <legend className="lk-text-translate-direction__legend">翻譯方向</legend>
          {DIRECTIONS.map((opt) => (
            <label key={opt.value} className="lk-text-translate-direction__option">
              <input
                type="radio"
                name="lk-text-translate-direction"
                value={opt.value}
                checked={direction === opt.value}
                onChange={() => setDirection(opt.value)}
                disabled={submitting}
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </fieldset>

        <textarea
          className="lk-form-control lk-text-translate-input"
          rows={3}
          maxLength={INTERPRETER_TEXT_SOURCE_MAX_LENGTH}
          placeholder="請輸入要翻譯的中文或印尼文（Enter 送出，Shift+Enter 換行）"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={submitting}
          aria-label="翻譯輸入"
          onInput={(e) => e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
        />

        <div className="lk-text-translate-meta">
          <span>{trimmed.length} / {INTERPRETER_TEXT_SOURCE_MAX_LENGTH}</span>
          <label className="lk-text-translate-sync">
            <input
              type="checkbox"
              checked={syncToChat}
              onChange={(e) => setSyncToChat(e.target.checked)}
              disabled={submitting}
            />
            <span>同步到聊天室</span>
          </label>
        </div>

        <div className="lk-text-translate-actions">
          {submitting && (
            <span className="lk-text-translate-actions__status" aria-live="polite">
              翻譯中…
            </span>
          )}
          <button
            type="button"
            className="lk-3d-button lk-3d-button--primary lk-3d-button--small"
            onClick={() => void onSubmit()}
            disabled={!canSubmit}
            aria-busy={submitting}
          >
            翻譯
          </button>
        </div>

        {error && (
          <div role="alert" className="lk-panel-banner lk-panel-banner--error">
            {error}
          </div>
        )}
      </div>

      <ul className="lk-interpreter-text-list" aria-label="打字翻譯結果">
        {props.textEntries.length === 0 ? (
          <li className="lk-interpreter-text-list__empty">尚未有打字翻譯。送出後會即時顯示在這裡。</li>
        ) : (
          props.textEntries
            .slice()
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((entry) => {
              const isSelf = entry.speakerId === localIdentity || entry.speakerName === localName;
              return (
                <li
                  key={entry.id}
                  className={`lk-interpreter-text-item${isSelf ? ' lk-interpreter-text-item--self' : ''}`}
                >
                  <div className="lk-interpreter-text-item__meta">
                    <span className="lk-interpreter-text-item__speaker">{entry.speakerName}</span>
                    <span className="lk-interpreter-text-item__tag">{isSelf ? '自己' : '對方'}</span>
                    <span>
                      {entry.detectedSourceLanguage} → {entry.targetLanguage}
                    </span>
                    <span>{formatTime(entry.createdAt)}</span>
                  </div>
                  <div className="lk-interpreter-text-item__source">{entry.sourceText}</div>
                  <div className="lk-interpreter-text-item__translated">{entry.translatedText}</div>
                </li>
              );
            })
        )}
      </ul>
    </div>
  );
}
