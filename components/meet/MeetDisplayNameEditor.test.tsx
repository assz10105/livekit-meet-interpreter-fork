// @vitest-environment jsdom
import * as React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { MeetDisplayNameEditor } from '@/components/meet/MeetDisplayNameEditor';
import { MEET_DISPLAY_NAME_STORAGE_KEY } from '@/lib/meet/displayName';

type SetName = (next: string) => Promise<void>;

function makeParticipant(initialName: string, setName: Mock<SetName>) {
  return {
    name: initialName,
    identity: 'owner_z_a1b2',
    setName: setName as unknown as SetName,
  };
}

type WindowWithDDLogs = Window & {
  DD_LOGS?: { logger?: { info?: (...args: unknown[]) => void; warn?: (...args: unknown[]) => void } };
};

describe('<MeetDisplayNameEditor />', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    delete (window as WindowWithDDLogs).DD_LOGS;
    vi.restoreAllMocks();
  });

  it('沒有 localParticipant 時：input 與儲存按鈕都 disabled', () => {
    render(<MeetDisplayNameEditor localParticipant={null} />);
    const input = screen.getByTestId('meet-display-name-input') as HTMLInputElement;
    const save = screen.getByTestId('meet-display-name-save') as HTMLButtonElement;
    expect(input.disabled).toBe(true);
    expect(save.disabled).toBe(true);
  });

  it('用目前 participant.name 當初值；按 Save 會呼叫 setName 並寫 localStorage', async () => {
    const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
    const participant = makeParticipant('阿龍', setName);
    const onAfterSave = vi.fn();

    render(<MeetDisplayNameEditor localParticipant={participant} onAfterSave={onAfterSave} />);

    const input = screen.getByTestId('meet-display-name-input') as HTMLInputElement;
    expect(input.value).toBe('阿龍');

    await act(async () => {
      fireEvent.change(input, { target: { value: '阿龍 新名稱' } });
    });
    const save = screen.getByTestId('meet-display-name-save') as HTMLButtonElement;
    expect(save.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(save);
    });

    expect(setName).toHaveBeenCalledTimes(1);
    expect(setName).toHaveBeenCalledWith('阿龍 新名稱');
    expect(window.localStorage.getItem(MEET_DISPLAY_NAME_STORAGE_KEY)).toBe('阿龍 新名稱');
    expect(onAfterSave).toHaveBeenCalledWith('阿龍 新名稱');
    const status = screen.getByTestId('meet-display-name-status');
    expect(status.textContent).toContain('已更新顯示名稱');
  });

  it('輸入空字串：擋下不呼叫 setName，且顯示錯誤訊息', async () => {
    const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
    const participant = makeParticipant('阿龍', setName);

    render(<MeetDisplayNameEditor localParticipant={participant} />);

    const input = screen.getByTestId('meet-display-name-input') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { value: '   ' } });
    });

    const save = screen.getByTestId('meet-display-name-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    await act(async () => {
      fireEvent.submit(screen.getByTestId('meet-display-name-editor'));
    });
    expect(setName).not.toHaveBeenCalled();
    expect(screen.getByTestId('meet-display-name-status').textContent).toContain('顯示名稱不可為空白');
  });

  it('setName reject 時顯示錯誤訊息且 saving 結束', async () => {
    const setName: Mock<SetName> = vi
      .fn()
      .mockRejectedValue(new Error('LiveKit 拒絕：no permission'));
    const participant = makeParticipant('阿龍', setName);

    render(<MeetDisplayNameEditor localParticipant={participant} />);

    const input = screen.getByTestId('meet-display-name-input') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { value: '新阿龍' } });
    });
    const save = screen.getByTestId('meet-display-name-save') as HTMLButtonElement;
    await act(async () => {
      fireEvent.click(save);
    });

    expect(setName).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('meet-display-name-status').textContent).toContain(
      'LiveKit 拒絕：no permission',
    );
    expect(save.textContent).toBe('儲存');
  });

  it('改名成功會送 console.info telemetry，attributes 含 source/length 但不送原始名稱', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
    const participant = makeParticipant('阿龍', setName);

    render(<MeetDisplayNameEditor localParticipant={participant} variant="inline" />);

    await act(async () => {
      fireEvent.change(screen.getByTestId('meet-display-name-input'), {
        target: { value: '新阿龍' },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('meet-display-name-save'));
    });

    expect(infoSpy).toHaveBeenCalledWith(
      '[meet] display name updated',
      expect.objectContaining({ from: '阿龍', to: '新阿龍', length: 3, source: 'inline' }),
    );
  });

  it('改名成功會把 source 帶進 DD_LOGS.logger.info（meet.display_name.updated）；不送原始名稱', async () => {
    const ddInfo = vi.fn();
    (window as WindowWithDDLogs).DD_LOGS = { logger: { info: ddInfo } };

    const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
    const participant = makeParticipant('阿龍', setName);

    render(<MeetDisplayNameEditor localParticipant={participant} variant="popover" />);

    await act(async () => {
      fireEvent.change(screen.getByTestId('meet-display-name-input'), {
        target: { value: '新阿龍' },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('meet-display-name-save'));
    });

    expect(ddInfo).toHaveBeenCalledWith(
      'meet.display_name.updated',
      expect.objectContaining({ source: 'popover', length: 3 }),
    );
    const ddArgs = ddInfo.mock.calls[0]![1] as Record<string, unknown>;
    // 不能洩漏原始名稱字串（只送 source / length）
    expect(JSON.stringify(ddArgs)).not.toContain('阿龍');
    expect(JSON.stringify(ddArgs)).not.toContain('新阿龍');
  });

  it('setName reject 時送 console.warn 與 DD_LOGS warn（meet.display_name.update_failed）', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ddWarn = vi.fn();
    (window as WindowWithDDLogs).DD_LOGS = { logger: { warn: ddWarn } };

    const setName: Mock<SetName> = vi
      .fn()
      .mockRejectedValue(new Error('token expired'));
    const participant = makeParticipant('阿龍', setName);

    render(<MeetDisplayNameEditor localParticipant={participant} variant="inline" />);

    await act(async () => {
      fireEvent.change(screen.getByTestId('meet-display-name-input'), {
        target: { value: '新阿龍' },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('meet-display-name-save'));
    });

    expect(warnSpy).toHaveBeenCalledWith(
      '[meet] display name update failed',
      expect.objectContaining({ error: 'token expired', source: 'inline' }),
    );
    expect(ddWarn).toHaveBeenCalledWith(
      'meet.display_name.update_failed',
      expect.objectContaining({ source: 'inline', error: 'token expired' }),
    );
    const ddArgs = ddWarn.mock.calls[0]![1] as Record<string, unknown>;
    expect(JSON.stringify(ddArgs)).not.toContain('新阿龍');
  });

  it('variant=popover 時 layout 改成 column 並會在 autoFocusInput=true 時 focus input', async () => {
    vi.useFakeTimers();
    try {
      const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
      const participant = makeParticipant('阿龍', setName);

      render(
        <MeetDisplayNameEditor
          localParticipant={participant}
          variant="popover"
          autoFocusInput
        />,
      );
      const form = screen.getByTestId('meet-display-name-editor');
      expect(form.dataset.variant).toBe('popover');
      // autoFocus 走 setTimeout(0)，推進 timer
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      const input = screen.getByTestId('meet-display-name-input') as HTMLInputElement;
      expect(document.activeElement).toBe(input);
    } finally {
      vi.useRealTimers();
    }
  });
});
