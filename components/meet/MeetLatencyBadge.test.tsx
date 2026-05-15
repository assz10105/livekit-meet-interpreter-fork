// @vitest-environment jsdom
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import {
  MeetLatencyBadge,
  type ConnectionQualityChangedListener,
  type MeetLatencyBadgeRoomLike,
} from '@/components/meet/MeetLatencyBadge';

type GetStats = () => Promise<RTCStatsReport>;

/** 用 Map 模擬 RTCStatsReport，因為它本質上是 iterable Map-like。 */
function statsReportFromMap(entries: Array<[string, Record<string, unknown>]>): RTCStatsReport {
  return new Map(entries) as unknown as RTCStatsReport;
}

/** 一個極簡 EventEmitter，僅供測試訂閱 ConnectionQualityChanged 行為使用。 */
function createEventEmitter() {
  const listeners = new Map<string, Set<ConnectionQualityChangedListener>>();
  return {
    on(event: 'connectionQualityChanged', fn: ConnectionQualityChangedListener) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(fn);
    },
    off(event: 'connectionQualityChanged', fn: ConnectionQualityChangedListener) {
      listeners.get(event)?.delete(fn);
    },
    emit(
      event: 'connectionQualityChanged',
      ...args: Parameters<ConnectionQualityChangedListener>
    ) {
      const set = listeners.get(event);
      if (!set) return;
      for (const fn of set) fn(...args);
    },
    listenerCount(event: 'connectionQualityChanged') {
      return listeners.get(event)?.size ?? 0;
    },
  };
}

function makeRoom(
  getStats: Mock<GetStats>,
  options: { localIdentity?: string } = {},
): MeetLatencyBadgeRoomLike & {
  emit: (event: 'connectionQualityChanged', ...args: Parameters<ConnectionQualityChangedListener>) => void;
  listenerCount: (event: 'connectionQualityChanged') => number;
} {
  const emitter = createEventEmitter();
  return {
    engine: {
      pcManager: {
        publisher: {
          getStats: getStats as unknown as GetStats,
        },
      },
    },
    localParticipant: { identity: options.localIdentity ?? 'me-1' },
    on: emitter.on,
    off: emitter.off,
    emit: emitter.emit,
    listenerCount: emitter.listenerCount,
  };
}

describe('<MeetLatencyBadge />', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(new Date('2026-05-15T10:00:00.000Z'));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      writable: true,
      value: 'visible',
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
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

  it('顯示連線品質中文與 nominated candidate-pair 換算的 RTT', async () => {
    const getStats: Mock<GetStats> = vi.fn().mockResolvedValue(
      statsReportFromMap([
        ['cp-1', { type: 'candidate-pair', nominated: false, currentRoundTripTime: 0.4 }],
        ['cp-2', { type: 'candidate-pair', nominated: true, currentRoundTripTime: 0.123 }],
        ['transport-1', { type: 'transport', selectedCandidatePairId: 'cp-2' }],
      ]),
    );
    const room = makeRoom(getStats);

    await act(async () => {
      render(
        <MeetLatencyBadge
          room={room}
          localParticipant={{ connectionQuality: 'good', identity: 'me-1' }}
          refreshIntervalMs={5_000}
        />,
      );
    });
    // initial fetch + state flush
    await advance(0);

    expect(getStats).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('meet-latency-badge-quality').textContent).toBe('連線 良好');
    expect(screen.getByTestId('meet-latency-badge-rtt').textContent).toBe('延遲 123 ms');
  });

  it('getStats reject 時 fallback 顯示「延遲 -- ms」且不崩潰', async () => {
    const getStats: Mock<GetStats> = vi.fn().mockRejectedValue(new Error('boom'));
    const room = makeRoom(getStats);

    await act(async () => {
      render(
        <MeetLatencyBadge
          room={room}
          localParticipant={{ connectionQuality: 'poor', identity: 'me-1' }}
          refreshIntervalMs={5_000}
        />,
      );
    });
    await advance(0);

    expect(getStats).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('meet-latency-badge-quality').textContent).toBe('連線 不穩');
    expect(screen.getByTestId('meet-latency-badge-rtt').textContent).toBe('延遲 -- ms');
  });

  it('每 refreshIntervalMs 會輪詢一次；unmount 後 setInterval 不再呼叫', async () => {
    const getStats: Mock<GetStats> = vi.fn().mockResolvedValue(
      statsReportFromMap([
        ['cp-1', { type: 'candidate-pair', nominated: true, currentRoundTripTime: 0.05 }],
      ]),
    );
    const room = makeRoom(getStats);

    let unmount: () => void = () => {};
    await act(async () => {
      const rendered = render(
        <MeetLatencyBadge
          room={room}
          localParticipant={{ connectionQuality: 'excellent', identity: 'me-1' }}
          refreshIntervalMs={2_000}
        />,
      );
      unmount = rendered.unmount;
    });
    await advance(0);
    expect(getStats).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('meet-latency-badge-rtt').textContent).toBe('延遲 50 ms');

    await advance(2_500);
    expect(getStats.mock.calls.length).toBeGreaterThanOrEqual(2);
    const callsBeforeUnmount = getStats.mock.calls.length;

    await act(async () => {
      unmount();
    });
    await advance(5_000);
    expect(getStats.mock.calls.length).toBe(callsBeforeUnmount);
  });

  it('document.visibilityState 為 hidden 時暫停輪詢；回到 visible 立刻補抓一次', async () => {
    const getStats: Mock<GetStats> = vi.fn().mockResolvedValue(
      statsReportFromMap([
        ['cp-1', { type: 'candidate-pair', nominated: true, currentRoundTripTime: 0.08 }],
      ]),
    );
    const room = makeRoom(getStats);

    await act(async () => {
      render(
        <MeetLatencyBadge
          room={room}
          localParticipant={{ connectionQuality: 'good', identity: 'me-1' }}
          refreshIntervalMs={2_000}
        />,
      );
    });
    await advance(0);
    expect(getStats).toHaveBeenCalledTimes(1);

    await act(async () => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(5_000);
    expect(getStats).toHaveBeenCalledTimes(1);

    await act(async () => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(0);
    expect(getStats.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('room 為空時優雅 fallback：不呼叫任何東西、顯示 -- ms 與「未知」', async () => {
    await act(async () => {
      render(<MeetLatencyBadge room={null} localParticipant={null} refreshIntervalMs={2_000} />);
    });
    await advance(0);

    expect(screen.getByTestId('meet-latency-badge-quality').textContent).toBe('連線 未知');
    expect(screen.getByTestId('meet-latency-badge-rtt').textContent).toBe('延遲 -- ms');
  });

  it('subscribe RoomEvent.ConnectionQualityChanged：本機事件會把 quality 由 Excellent 推到 Poor', async () => {
    const getStats: Mock<GetStats> = vi.fn().mockResolvedValue(
      statsReportFromMap([
        ['cp-1', { type: 'candidate-pair', nominated: true, currentRoundTripTime: 0.05 }],
      ]),
    );
    const room = makeRoom(getStats, { localIdentity: 'me-1' });

    await act(async () => {
      render(
        <MeetLatencyBadge
          room={room}
          localParticipant={{ connectionQuality: 'excellent', identity: 'me-1' }}
          refreshIntervalMs={5_000}
        />,
      );
    });
    await advance(0);
    expect(screen.getByTestId('meet-latency-badge-quality').textContent).toBe('連線 極佳');
    expect(room.listenerCount('connectionQualityChanged')).toBe(1);

    await act(async () => {
      room.emit('connectionQualityChanged', 'poor', { identity: 'me-1' });
    });

    expect(screen.getByTestId('meet-latency-badge-quality').textContent).toBe('連線 不穩');
  });

  it('其他參與者的 ConnectionQualityChanged 不會影響本機 UI', async () => {
    const getStats: Mock<GetStats> = vi.fn().mockResolvedValue(
      statsReportFromMap([
        ['cp-1', { type: 'candidate-pair', nominated: true, currentRoundTripTime: 0.05 }],
      ]),
    );
    const room = makeRoom(getStats, { localIdentity: 'me-1' });

    await act(async () => {
      render(
        <MeetLatencyBadge
          room={room}
          localParticipant={{ connectionQuality: 'good', identity: 'me-1' }}
          refreshIntervalMs={5_000}
        />,
      );
    });
    await advance(0);
    expect(screen.getByTestId('meet-latency-badge-quality').textContent).toBe('連線 良好');

    await act(async () => {
      // 別人 identity 的事件不該動到本機顯示
      room.emit('connectionQualityChanged', 'lost', { identity: 'someone-else' });
    });
    expect(screen.getByTestId('meet-latency-badge-quality').textContent).toBe('連線 良好');
  });

  it('unmount 時會 off 掉 ConnectionQualityChanged listener', async () => {
    const getStats: Mock<GetStats> = vi.fn().mockResolvedValue(
      statsReportFromMap([
        ['cp-1', { type: 'candidate-pair', nominated: true, currentRoundTripTime: 0.05 }],
      ]),
    );
    const room = makeRoom(getStats, { localIdentity: 'me-1' });

    let unmount: () => void = () => {};
    await act(async () => {
      const rendered = render(
        <MeetLatencyBadge
          room={room}
          localParticipant={{ connectionQuality: 'good', identity: 'me-1' }}
          refreshIntervalMs={5_000}
        />,
      );
      unmount = rendered.unmount;
    });
    await advance(0);
    expect(room.listenerCount('connectionQualityChanged')).toBe(1);

    await act(async () => {
      unmount();
    });
    expect(room.listenerCount('connectionQualityChanged')).toBe(0);
  });
});
