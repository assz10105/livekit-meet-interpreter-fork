'use client';

import * as React from 'react';

import {
  MEET_DISPLAY_NAME_MAX_LENGTH,
  sanitizeDisplayName,
  writeStoredMeetDisplayName,
} from '@/lib/meet/displayName';
import {
  emitDisplayNameUpdateFailed,
  emitDisplayNameUpdated,
  type MeetDisplayNameTelemetrySource,
} from '@/lib/meet/telemetry';

/**
 * 與 LiveKit `LocalParticipant` 的最小介面對齊：
 * - `name` 為房內其他人看到的顯示名稱（透過 `setName` 同步給其他成員）。
 * - `setName` 失敗時會 reject Promise；UI 必須顯示錯誤並維持本機輸入值。
 *
 * 用 narrow 介面的目的是讓測試可以直接 mock，不必拉整個 `livekit-client`。
 */
export type MeetDisplayNameEditorParticipant = {
  name?: string;
  identity?: string;
  setName: (name: string) => Promise<void>;
};

export type MeetDisplayNameEditorVariant = 'inline' | 'popover';

export type MeetDisplayNameEditorProps = {
  localParticipant?: MeetDisplayNameEditorParticipant | null;
  /** 顯示在輸入框旁的額外 className（例如要控制版面寬度）。 */
  className?: string;
  /** 儲存成功後的回呼，方便外層 toast 或 telemetry。 */
  onAfterSave?: (name: string) => void;
  /**
   * 版面變體：
   * - `inline`（預設）：左上角 cluster 用、單列水平排列。
   * - `popover`：放在 popover 內，採垂直堆疊；input 寬度較大。
   * 也會用來推 telemetry source（除非父層另傳 `source` 覆蓋）。
   */
  variant?: MeetDisplayNameEditorVariant;
  /**
   * 覆寫 telemetry 的來源欄位；通常 `inline` / `popover` 直接由 `variant` 推斷，
   * 但 PreJoin（`prejoin`）等情境可由外層明確傳入。
   */
  source?: MeetDisplayNameTelemetrySource;
  /** popover 開啟時要 auto focus；外層會在開啟時設成 true。 */
  autoFocusInput?: boolean;
};

const FIELD_INPUT_ID = 'lk-meet-display-name-input';

export function MeetDisplayNameEditor(props: MeetDisplayNameEditorProps) {
  const { localParticipant } = props;
  const variant: MeetDisplayNameEditorVariant = props.variant ?? 'inline';
  const telemetrySource: MeetDisplayNameTelemetrySource =
    props.source ?? (variant === 'popover' ? 'popover' : 'inline');
  const remoteName = localParticipant?.name?.trim() ?? '';

  const [draft, setDraft] = React.useState<string>(remoteName);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const lastSyncedRemoteRef = React.useRef<string>(remoteName);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  // 房內名稱被其他來源（例如 reconnect、metadata 同步）改了之後，
  // 在使用者沒有正在編輯時把 input 也跟上；如果使用者已經在打字就不要覆寫。
  React.useEffect(() => {
    if (lastSyncedRemoteRef.current === remoteName) return;
    lastSyncedRemoteRef.current = remoteName;
    setDraft((current) => {
      if (sanitizeDisplayName(current) === sanitizeDisplayName(remoteName)) return current;
      // 只有在 input 仍是上一個 remote 名稱（也就是使用者沒在編輯）時才覆寫
      if (sanitizeDisplayName(current) === '' || current === lastSyncedRemoteRef.current) {
        return remoteName;
      }
      return current;
    });
  }, [remoteName]);

  React.useEffect(() => {
    if (!props.autoFocusInput) return;
    const el = inputRef.current;
    if (!el) return;
    // 等到 paint 之後再 focus，避免 popover 還沒上 DOM 就跑 focus()
    const id = window.setTimeout(() => {
      try {
        el.focus({ preventScroll: true });
        el.select();
      } catch {
        /* ignore focus errors */
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [props.autoFocusInput]);

  const trimmedDraft = sanitizeDisplayName(draft);
  const dirty = trimmedDraft.length > 0 && trimmedDraft !== sanitizeDisplayName(remoteName);
  const disableSave =
    !localParticipant || saving || trimmedDraft.length === 0 || !dirty;

  const onSubmit = React.useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!localParticipant) return;
      setError(null);
      setInfo(null);
      const next = sanitizeDisplayName(draft);
      if (next.length === 0) {
        setError('顯示名稱不可為空白');
        return;
      }
      const previous = sanitizeDisplayName(remoteName);
      if (next === previous) {
        return;
      }
      setSaving(true);
      try {
        await localParticipant.setName(next);
        writeStoredMeetDisplayName(next);
        lastSyncedRemoteRef.current = next;
        setInfo('已更新顯示名稱');
        emitDisplayNameUpdated({ from: previous, to: next, source: telemetrySource });
        props.onAfterSave?.(next);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        emitDisplayNameUpdateFailed({ error: message, source: telemetrySource });
      } finally {
        setSaving(false);
      }
    },
    [draft, localParticipant, props, remoteName, telemetrySource],
  );

  const isPopover = variant === 'popover';

  return (
    <form
      className={[
        'lk-meet-display-name-editor',
        isPopover ? 'lk-meet-display-name-editor--popover' : 'lk-meet-display-name-editor--inline',
        props.className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid="meet-display-name-editor"
      data-variant={variant}
      onSubmit={(event) => void onSubmit(event)}
      style={{
        display: 'flex',
        flexDirection: isPopover ? 'column' : 'row',
        alignItems: isPopover ? 'stretch' : 'center',
        gap: isPopover ? 8 : 6,
        background: isPopover ? 'transparent' : 'rgba(15,23,42,0.72)',
        border: isPopover ? 'none' : '1px solid rgba(255,255,255,0.18)',
        borderRadius: isPopover ? 0 : 999,
        padding: isPopover ? 0 : '4px 8px 4px 10px',
        color: '#e2e8f0',
        fontSize: 12,
        lineHeight: 1.2,
        backdropFilter: isPopover ? 'none' : 'blur(6px)',
      }}
    >
      <label
        htmlFor={FIELD_INPUT_ID}
        style={{ fontWeight: 600, opacity: 0.85 }}
        title={remoteName ? `其他人目前看到：「${remoteName}」` : '其他人目前看到：（尚未設定）'}
      >
        我的顯示名
      </label>
      <input
        id={FIELD_INPUT_ID}
        ref={inputRef}
        data-testid="meet-display-name-input"
        type="text"
        autoComplete="off"
        spellCheck={false}
        maxLength={MEET_DISPLAY_NAME_MAX_LENGTH}
        value={draft}
        disabled={!localParticipant || saving}
        onChange={(event) => {
          setDraft(event.target.value);
          if (error) setError(null);
          if (info) setInfo(null);
        }}
        placeholder={remoteName || '請輸入名稱'}
        style={{
          flex: isPopover ? 'none' : '0 1 160px',
          minWidth: 0,
          width: isPopover ? '100%' : undefined,
          background: 'rgba(15,23,42,0.85)',
          border: '1px solid rgba(255,255,255,0.18)',
          borderRadius: 6,
          color: '#f8fafc',
          padding: isPopover ? '6px 10px' : '4px 8px',
          fontSize: 12,
        }}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          justifyContent: isPopover ? 'flex-end' : 'flex-start',
          width: isPopover ? '100%' : 'auto',
        }}
      >
        <button
          type="submit"
          data-testid="meet-display-name-save"
          className="lk-button lk-button-secondary"
          disabled={disableSave}
          title={disableSave && !saving ? '請輸入新的顯示名稱' : '儲存'}
          style={{ fontSize: 12, padding: isPopover ? '6px 12px' : '4px 10px' }}
        >
          {saving ? '儲存中…' : '儲存'}
        </button>
        <span
          data-testid="meet-display-name-status"
          aria-live="polite"
          style={{
            maxWidth: isPopover ? 'none' : 220,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: isPopover ? 'normal' : 'nowrap',
            flex: isPopover ? 1 : 'none',
            color: error ? '#fca5a5' : info ? '#86efac' : '#94a3b8',
            fontSize: 11,
            opacity: error || info || remoteName ? 1 : 0.65,
          }}
        >
          {error
            ? `錯誤：${error}`
            : info
              ? info
              : remoteName
                ? `其他人看到：${remoteName}`
                : '尚未同步'}
        </span>
      </div>
    </form>
  );
}
