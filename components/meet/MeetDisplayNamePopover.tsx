'use client';

import * as React from 'react';

import {
  MeetDisplayNameEditor,
  type MeetDisplayNameEditorParticipant,
} from '@/components/meet/MeetDisplayNameEditor';

export type MeetDisplayNamePopoverProps = {
  localParticipant?: MeetDisplayNameEditorParticipant | null;
  /** 觸發按鈕的額外 className（例如要強制定位）。 */
  className?: string;
  /**
   * 控制 popover 開合：未提供則內部自行管理；提供時為受控模式，外層需處理 onOpenChange。
   * 預設不傳（uncontrolled）。
   */
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
};

/**
 * 窄螢幕用的會議顯示名稱 popover：
 *
 * - 觸發按鈕沿用既有 `lk-button lk-button-secondary`，文案「目前名稱：{name}」/「改名稱」。
 * - Popover 用 `position: absolute` 對齊觸發按鈕下方，`document.mousedown` 監聽外部點擊收合，
 *   `Escape` 鍵也會收合；開啟時 auto focus 進 input。
 * - 內容直接套用既有 `<MeetDisplayNameEditor variant="popover" />`，不重複實作。
 */
export function MeetDisplayNamePopover(props: MeetDisplayNamePopoverProps) {
  const isControlled = typeof props.open === 'boolean';
  const [innerOpen, setInnerOpen] = React.useState(false);
  const open = isControlled ? !!props.open : innerOpen;

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setInnerOpen(next);
      props.onOpenChange?.(next);
    },
    [isControlled, props],
  );

  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (event: MouseEvent) => {
      const root = rootRef.current;
      if (!root) return;
      const target = event.target as Node | null;
      if (target && root.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        // 把焦點還給觸發按鈕，方便鍵盤使用者
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, setOpen]);

  const remoteName = props.localParticipant?.name?.trim() ?? '';
  const triggerLabel = remoteName ? `目前名稱：${remoteName}` : '改名稱';

  const handleAfterSave = React.useCallback(() => {
    setOpen(false);
  }, [setOpen]);

  return (
    <div
      ref={rootRef}
      className={['lk-meet-display-name-popover-root', props.className ?? '']
        .filter(Boolean)
        .join(' ')}
      style={{ position: 'relative', display: 'inline-flex' }}
      data-testid="meet-display-name-popover-root"
    >
      <button
        type="button"
        ref={triggerRef}
        className="lk-button lk-button-secondary lk-meet-display-name-popover-trigger"
        data-testid="meet-display-name-popover-trigger"
        aria-haspopup="dialog"
        aria-expanded={open ? 'true' : 'false'}
        title={remoteName ? `其他人目前看到：${remoteName}（點擊改名）` : '為這場會議改個名稱'}
        onClick={() => setOpen(!open)}
        style={{ fontSize: 12, padding: '6px 10px' }}
      >
        {triggerLabel}
      </button>
      {open && (
        <div
          className="lk-meet-display-name-popover"
          role="dialog"
          aria-label="改名稱"
          data-testid="meet-display-name-popover"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 30,
            minWidth: 260,
            maxWidth: 'min(92vw, 320px)',
            background: 'rgba(15,23,42,0.96)',
            border: '1px solid rgba(255,255,255,0.18)',
            borderRadius: 10,
            padding: '10px 12px',
            color: '#e2e8f0',
            boxShadow: '0 14px 32px rgba(0,0,0,0.45)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <MeetDisplayNameEditor
            variant="popover"
            localParticipant={props.localParticipant}
            autoFocusInput={open}
            onAfterSave={handleAfterSave}
          />
        </div>
      )}
    </div>
  );
}
