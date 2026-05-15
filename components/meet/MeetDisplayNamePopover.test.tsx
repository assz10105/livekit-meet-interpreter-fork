// @vitest-environment jsdom
import * as React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { MeetDisplayNamePopover } from '@/components/meet/MeetDisplayNamePopover';

type SetName = (next: string) => Promise<void>;

function makeParticipant(initialName: string, setName: Mock<SetName>) {
  return {
    name: initialName,
    identity: 'owner_z_a1b2',
    setName: setName as unknown as SetName,
  };
}

describe('<MeetDisplayNamePopover />', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('預設不開啟 popover；點擊觸發按鈕後會打開', async () => {
    const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
    const participant = makeParticipant('阿龍', setName);

    render(<MeetDisplayNamePopover localParticipant={participant} />);
    expect(screen.queryByTestId('meet-display-name-popover')).toBeNull();

    const trigger = screen.getByTestId('meet-display-name-popover-trigger');
    expect(trigger.textContent).toContain('阿龍');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    await act(async () => {
      fireEvent.click(trigger);
    });
    expect(screen.getByTestId('meet-display-name-popover')).toBeTruthy();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('點 popover 外面會收合；點 popover 內部不會', async () => {
    const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
    const participant = makeParticipant('阿龍', setName);

    render(
      <div>
        <MeetDisplayNamePopover localParticipant={participant} />
        <div data-testid="outside" style={{ width: 100, height: 100 }}>
          外面
        </div>
      </div>,
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId('meet-display-name-popover-trigger'));
    });
    expect(screen.getByTestId('meet-display-name-popover')).toBeTruthy();

    // 點 popover 內輸入框，應該保持開啟
    await act(async () => {
      fireEvent.mouseDown(screen.getByTestId('meet-display-name-input'));
    });
    expect(screen.queryByTestId('meet-display-name-popover')).toBeTruthy();

    // 點 popover 外的 div，應該收合
    await act(async () => {
      fireEvent.mouseDown(screen.getByTestId('outside'));
    });
    expect(screen.queryByTestId('meet-display-name-popover')).toBeNull();
  });

  it('按 Esc 鍵會收合 popover', async () => {
    const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
    const participant = makeParticipant('阿龍', setName);

    render(<MeetDisplayNamePopover localParticipant={participant} />);

    await act(async () => {
      fireEvent.click(screen.getByTestId('meet-display-name-popover-trigger'));
    });
    expect(screen.getByTestId('meet-display-name-popover')).toBeTruthy();

    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(screen.queryByTestId('meet-display-name-popover')).toBeNull();
  });

  it('儲存成功後 popover 會自動收合', async () => {
    vi.useFakeTimers();
    try {
      const setName: Mock<SetName> = vi.fn().mockResolvedValue(undefined);
      const participant = makeParticipant('阿龍', setName);

      render(<MeetDisplayNamePopover localParticipant={participant} />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('meet-display-name-popover-trigger'));
      });
      // 等 autoFocus setTimeout 跑完
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });

      const input = screen.getByTestId('meet-display-name-input') as HTMLInputElement;
      await act(async () => {
        fireEvent.change(input, { target: { value: '新阿龍' } });
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId('meet-display-name-save'));
      });
      // 把 microtasks 跑完
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      expect(setName).toHaveBeenCalledWith('新阿龍');
      expect(screen.queryByTestId('meet-display-name-popover')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
