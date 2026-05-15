// @vitest-environment jsdom
import * as React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { AgentControlPanel } from '@/components/interpreter/AgentControlPanel';

type AgentResult = {
  action: 'start' | 'stop' | 'restart' | 'status';
  runtime: { kind: 'windows-local' | 'linux-compose' | 'unsupported'; detail: string };
  ok: boolean;
  running: boolean;
  pid?: number;
  message: string;
  logTail: string;
};

function buildResult(overrides?: Partial<AgentResult>): AgentResult {
  return {
    action: 'status',
    runtime: { kind: 'linux-compose', detail: 'fake compose' },
    ok: true,
    running: false,
    message: '預設狀態 log',
    logTail: '',
    ...overrides,
  };
}

function jsonResponse(body: unknown, init?: { status?: number }): Response {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('<AgentControlPanel /> (RTL + jsdom)', () => {
  let fetchMock: Mock<typeof fetch>;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(new Date('2026-05-15T10:00:00.000Z'));
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** 推進時間，並且每一格 tick 都讓 React state 更新／pending promise 推進。 */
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

  it('掛載後抓一次狀態，顯示 runtime 標籤、最後更新時間與下一次倒數', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(buildResult({ running: false })));

    await act(async () => {
      render(<AgentControlPanel />);
    });
    await advance(0); // flush initial fetch

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/interpreter/agent');

    expect(screen.getByText(/Linux Docker/)).toBeTruthy();
    expect(screen.getByText(/未執行/)).toBeTruthy();

    const intervalHint = screen.getByTestId('agent-control-interval-hint');
    expect(intervalHint.textContent).toContain('每 15 秒');
    expect(intervalHint.textContent).not.toContain('退避');

    expect(screen.getByText('剛剛更新')).toBeTruthy();
    expect(screen.getByTestId('agent-control-next-in').textContent).toMatch(/下一次：1[45] 秒/);
  });

  it('關掉「自動刷新」會停止 polling、相隔 30 秒不會再呼叫 API', async () => {
    fetchMock.mockResolvedValue(jsonResponse(buildResult({ running: false })));

    await act(async () => {
      render(<AgentControlPanel />);
    });
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const checkbox = screen.getByLabelText('自動刷新') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);

    await act(async () => {
      fireEvent.click(checkbox);
    });
    expect(checkbox.checked).toBe(false);

    expect(screen.getByTestId('agent-control-next-in').textContent).toBe('自動刷新已關閉');

    await advance(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('running 時 polling 改為每 5 秒一次', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(buildResult({ running: true, pid: 12345, action: 'status' })),
    );

    await act(async () => {
      render(<AgentControlPanel />);
    });
    await advance(0);

    expect(screen.getByText(/PID 12345/)).toBeTruthy();
    expect(screen.getByTestId('agent-control-interval-hint').textContent).toContain('每 5 秒');

    fetchMock.mockClear();
    await advance(5_500);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('連續錯誤會把間隔以指數退避拉長並顯示「連續 N 次失敗」與「退避 xN」', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(buildResult({ running: false })))
      .mockResolvedValue(jsonResponse({ error: 'boom' }, { status: 500 }));

    await act(async () => {
      render(<AgentControlPanel />);
    });
    await advance(0);

    // 第一次失敗 → backoff x2
    await advance(16_000);

    const meta = screen.getByTestId('agent-control-meta');
    const errCount = within(meta).getByTestId('agent-control-consecutive-errors');
    expect(errCount.textContent).toMatch(/連續 1 次失敗/);

    const hint = screen.getByTestId('agent-control-interval-hint');
    expect(hint.textContent).toContain('退避 x2');
    expect(hint.textContent).toContain('每 30 秒');
  });

  it('「Last updated」會隨時間從「剛剛更新」走到「N 秒前更新」', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(buildResult({ running: false })));

    await act(async () => {
      render(<AgentControlPanel />);
    });
    await advance(0);
    expect(screen.getByText('剛剛更新')).toBeTruthy();

    await advance(7_000);
    const metaText = screen.getByTestId('agent-control-meta').textContent ?? '';
    expect(metaText).toMatch(/[5-9] 秒前更新|10 秒前更新/);
  });

  it('按「啟動 Agent」會 POST { action: "start" }；mutation 成功後刷新狀態', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(buildResult({ running: false })))
      .mockResolvedValueOnce(
        jsonResponse(
          buildResult({
            action: 'start',
            running: true,
            pid: 555,
            message: 'started PID=555',
          }),
        ),
      )
      .mockResolvedValue(
        jsonResponse(buildResult({ running: true, pid: 555, message: 'still running' })),
      );

    const onAfter = vi.fn();
    await act(async () => {
      render(<AgentControlPanel onAfterAction={onAfter} />);
    });
    await advance(0);

    const startBtn = screen.getByRole('button', { name: '啟動 Agent' });
    await act(async () => {
      fireEvent.click(startBtn);
    });
    await advance(0);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    // 改用陣列索引而非 ES2022 的 `Array.prototype.at`，配合本專案 tsconfig 的 ES2020 target。
    const lastCall = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]!;
    const init = lastCall[1] as RequestInit | undefined;
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ action: 'start' });

    // setTimeout(800ms) 後會觸發 follow-up refresh
    await advance(900);
    expect(onAfter).toHaveBeenCalled();
  });

  it('unsupported runtime 會顯示警告並走 60 秒間隔，不允許按啟動', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        buildResult({
          ok: false,
          running: false,
          runtime: { kind: 'unsupported', detail: '不支援的環境' },
          message: '不支援的環境',
        }),
      ),
    );

    await act(async () => {
      render(<AgentControlPanel />);
    });
    await advance(0);

    const matches = screen.getAllByText(/不支援/);
    expect(matches.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('不支援的環境')).toBeTruthy();
    expect(screen.getByTestId('agent-control-interval-hint').textContent).toContain('每 60 秒');
    const startBtn = screen.getByRole('button', { name: '啟動 Agent' }) as HTMLButtonElement;
    expect(startBtn.disabled).toBe(true);
  });
});
