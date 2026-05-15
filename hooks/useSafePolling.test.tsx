// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { useSafePolling } from '@/hooks/useSafeFetch';

function jsonResponse(body: unknown, init?: { status?: number }): Response {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('useSafePolling', () => {
  let fetchMock: Mock<typeof fetch>;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(new Date('2026-05-15T10:00:00.000Z'));
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      writable: true,
      value: 'visible',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function advance(ms: number) {
    const step = 100;
    let remaining = ms;
    while (remaining > 0) {
      const slice = Math.min(step, remaining);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(slice);
      });
      remaining -= slice;
    }
  }

  it('初次載入會 fetch 一次並帶回資料', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ hello: 'world' }));
    const { result } = renderHook(() =>
      useSafePolling<{ hello: string }>('/api/poll', { intervalMs: 1000 }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual({ hello: 'world' });
    expect(result.current.consecutiveErrors).toBe(0);
  });

  it('setEnabled(false) 後不再週期輪詢', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ v: 1 }));
    const { result } = renderHook(() => useSafePolling('/api/poll', { intervalMs: 1000 }));
    await act(async () => {
      await Promise.resolve();
    });
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.setEnabled(false);
    });
    await advance(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('pauseWhile 為 true 時不觸發後續輪詢，解除後會補打', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const { rerender } = renderHook(({ pw }: { pw: boolean }) => useSafePolling('/api/poll', { intervalMs: 1000, pauseWhile: pw }), {
      initialProps: { pw: true },
    });
    await act(async () => {
      await Promise.resolve();
    });
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await advance(3000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    rerender({ pw: false });
    await advance(2500);
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('連續失敗後套用退避，effectiveIntervalMs 變大', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ a: 1 })).mockResolvedValueOnce(new Response('err', { status: 500 }));

    const { result } = renderHook(() =>
      useSafePolling<{ a?: number }>('/api/poll', {
        intervalMs: 1000,
        backoff: { factor: 2, maxMs: 300_000 },
      }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    await advance(0);
    expect(result.current.consecutiveErrors).toBe(0);

    await advance(1500);
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.consecutiveErrors).toBe(1);
    expect(result.current.effectiveIntervalMs).toBe(2000);
  });

  it('頁面 hidden 時不輪詢，回到 visible 後會繼續', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    renderHook(() => useSafePolling('/api/poll', { intervalMs: 1000 }));
    await act(async () => {
      await Promise.resolve();
    });
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(2500);
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
