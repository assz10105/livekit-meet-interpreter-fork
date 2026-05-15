// @vitest-environment jsdom
import * as React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InterpreterListenLanguagePicker } from '@/components/interpreter/InterpreterListenLanguagePicker';
import { LISTEN_LANGUAGE_STORAGE_KEY } from '@/lib/interpreter/listenLanguage';

describe('<InterpreterListenLanguagePicker />', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('從 local participant metadata 顯示目前收聽語言', () => {
    render(
      <InterpreterListenLanguagePicker
        localParticipant={{
          metadata: JSON.stringify({ interpreterListenLanguage: 'en-US' }),
          setMetadata: vi.fn(),
        }}
      />,
    );

    const select = screen.getByLabelText('收聽語言') as HTMLSelectElement;
    expect(select.value).toBe('en-US');
    expect(screen.getByText(/Translator Agent 會依此語言輸出/)).toBeTruthy();
  });

  it('切換語言會保存 localStorage 並呼叫 setMetadata，且保留既有 metadata', async () => {
    // vitest 3.x 的 `vi.fn<T>()` 已收斂為「單一函式型別」泛型；舊的 <Args, Ret> 雙參數寫法
    // 在 vitest 3 變成只接 0–1 個 type arg。改成 `vi.fn<(metadata: string) => Promise<void>>()`。
    const setMetadata = vi
      .fn<(metadata: string) => Promise<void>>()
      .mockResolvedValue(undefined);

    render(
      <InterpreterListenLanguagePicker
        localParticipant={{
          metadata: JSON.stringify({ userId: 'u1', role: 'owner', interpreterListenLanguage: 'id-ID' }),
          setMetadata,
        }}
      />,
    );

    await act(async () => {
      fireEvent.change(screen.getByLabelText('收聽語言'), { target: { value: 'vi-VN' } });
    });

    expect(window.localStorage.getItem(LISTEN_LANGUAGE_STORAGE_KEY)).toBe('vi-VN');
    expect(setMetadata).toHaveBeenCalledTimes(1);
    expect(JSON.parse(setMetadata.mock.calls[0]![0])).toEqual({
      userId: 'u1',
      role: 'owner',
      interpreterListenLanguage: 'vi-VN',
    });
  });

  it('尚未連上 local participant 時停用選單', () => {
    render(<InterpreterListenLanguagePicker />);
    const select = screen.getByLabelText('收聽語言') as HTMLSelectElement;
    expect(select.disabled).toBe(true);
  });
});
