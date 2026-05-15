'use client';

import * as React from 'react';

export type SafeFetchState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  /** Last successful fetch timestamp (ms). 0 表示尚未成功 */
  fetchedAt: number;
};

const DEFAULT_TIMEOUT_MS = 8000;

export type UseSafeFetchOptions<T> = {
  timeoutMs?: number;
  auto?: boolean;
  transform?: (raw: unknown) => T;
  /**
   * 跨子網域部署（API 與前端不同 origin）時，請設為 `'include'` 以帶上 Cookie。
   * 未指定時不傳入 fetch（沿用瀏覽器預設，多為 `same-origin`）。
   */
  credentials?: RequestCredentials;
};

/**
 * 共用 GET JSON helper：自動 timeout、防連點、可中止。
 * - 同時間只允許一個請求；新請求會中止舊請求。
 * - 失敗或 timeout 時保留先前 data，但更新 error。
 * - 元件 unmount 時自動 abort，避免「set state on unmounted」警告。
 */
export function useSafeFetch<T>(
  url: string | null,
  options?: UseSafeFetchOptions<T>,
): SafeFetchState<T> & { refresh: () => Promise<void> } {
  const auto = options?.auto !== false;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const credentials = options?.credentials;
  const transformRef = React.useRef(options?.transform);
  React.useEffect(() => {
    transformRef.current = options?.transform;
  }, [options?.transform]);

  const [state, setState] = React.useState<SafeFetchState<T>>({
    data: null,
    loading: false,
    error: null,
    fetchedAt: 0,
  });

  const inflightRef = React.useRef<AbortController | null>(null);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inflightRef.current?.abort();
      inflightRef.current = null;
    };
  }, []);

  const refresh = React.useCallback(async () => {
    if (!url) return;
    inflightRef.current?.abort();
    const controller = new AbortController();
    inflightRef.current = controller;
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    if (mountedRef.current) {
      setState((prev) => ({ ...prev, loading: true, error: null }));
    }
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        signal: controller.signal,
        ...(credentials !== undefined ? { credentials } : {}),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const raw = (await res.json()) as unknown;
      const data = (transformRef.current ? transformRef.current(raw) : (raw as T)) as T;
      if (!mountedRef.current || controller.signal.aborted) return;
      setState({ data, loading: false, error: null, fetchedAt: Date.now() });
    } catch (err) {
      if (!mountedRef.current) return;
      if (controller.signal.aborted) {
        setState((prev) => ({
          ...prev,
          loading: false,
          error: '請求已逾時或被中止，請再試一次',
        }));
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      setState((prev) => ({ ...prev, loading: false, error: message }));
    } finally {
      clearTimeout(timer);
      if (inflightRef.current === controller) {
        inflightRef.current = null;
      }
    }
  }, [timeoutMs, url, credentials]);

  React.useEffect(() => {
    if (!auto || !url) return;
    void refresh();
  }, [auto, refresh, url]);

  return { ...state, refresh };
}

export type UseSafePollingOptions<T> = UseSafeFetchOptions<T> & {
  /** 計算下一次 poll 間隔（ms）。傳函式可依資料動態調整；回傳 <=0 / null / undefined 表示暫停。 */
  intervalMs: number | ((data: T | null) => number | null | undefined);
  /** 預設 true。 */
  enabled?: boolean;
  /** document.visibilityState === 'hidden' 時暫停 polling，預設 true。 */
  pauseOnHidden?: boolean;
  /** 從背景回到前景且距下次 poll >= visibilityKickThresholdMs 時，立刻補打一次。 */
  visibilityKickThresholdMs?: number;
  /** 連續錯誤指數退避；預設 factor=2、max=5 分鐘。 */
  backoff?: { factor?: number; maxMs?: number };
  /** 例如：mutation.loading 為 true 時暫停 polling。 */
  pauseWhile?: boolean;
};

export type UseSafePollingResult<T> = SafeFetchState<T> & {
  refresh: () => Promise<void>;
  enabled: boolean;
  setEnabled: (next: boolean) => void;
  /** 連續錯誤次數；成功後歸零。 */
  consecutiveErrors: number;
  /** 不含退避的當前理想間隔。 */
  baseIntervalMs: number | null;
  /** 套用退避後的實際間隔。 */
  effectiveIntervalMs: number | null;
  /** 預估下一次 poll 觸發的 epoch ms（毫秒）。可能為 null（已停）。 */
  nextPollAt: number | null;
};

const POLL_RECHECK_MS = 1_000;
const DEFAULT_BACKOFF_FACTOR = 2;
const DEFAULT_BACKOFF_MAX_MS = 5 * 60_000;
const DEFAULT_VISIBILITY_KICK_THRESHOLD_MS = 5_000;

/**
 * 共用 polling helper：在 useSafeFetch 之上加上週期觸發、可暫停、visibility-aware、
 * 連續錯誤指數退避，並把進度（next poll、connecutiveErrors）回傳給 UI。
 */
export function useSafePolling<T>(
  url: string | null,
  options: UseSafePollingOptions<T>,
): UseSafePollingResult<T> {
  const baseFetch = useSafeFetch<T>(url, options);
  const { data, error, fetchedAt, loading, refresh } = baseFetch;
  const intervalOpt = options.intervalMs;
  const pauseOnHidden = options.pauseOnHidden !== false;
  const visibilityKickThresholdMs =
    options.visibilityKickThresholdMs ?? DEFAULT_VISIBILITY_KICK_THRESHOLD_MS;
  const backoffFactor = options.backoff?.factor ?? DEFAULT_BACKOFF_FACTOR;
  const backoffMaxMs = options.backoff?.maxMs ?? DEFAULT_BACKOFF_MAX_MS;
  const pauseWhile = !!options.pauseWhile;

  const [enabled, setEnabled] = React.useState(options.enabled !== false);
  React.useEffect(() => {
    if (options.enabled === undefined) return;
    setEnabled(options.enabled);
  }, [options.enabled]);

  const refreshRef = React.useRef(refresh);
  React.useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const baseIntervalMs = React.useMemo<number | null>(() => {
    const v = typeof intervalOpt === 'function' ? intervalOpt(data) : intervalOpt;
    if (v == null || !Number.isFinite(v) || v <= 0) return null;
    return Math.max(250, Math.floor(v));
  }, [intervalOpt, data]);

  const [consecutiveErrors, setConsecutiveErrors] = React.useState(0);
  const lastSeenFetchedAtRef = React.useRef(0);
  const lastSeenErrorRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (loading) return;
    if (error && error !== lastSeenErrorRef.current) {
      lastSeenErrorRef.current = error;
      setConsecutiveErrors((n) => Math.min(n + 1, 12));
      return;
    }
    if (!error && fetchedAt > lastSeenFetchedAtRef.current) {
      lastSeenFetchedAtRef.current = fetchedAt;
      lastSeenErrorRef.current = null;
      setConsecutiveErrors(0);
    }
  }, [error, fetchedAt, loading]);

  const effectiveIntervalMs = React.useMemo<number | null>(() => {
    if (baseIntervalMs == null) return null;
    if (consecutiveErrors <= 0) return baseIntervalMs;
    const factor = backoffFactor ** Math.min(consecutiveErrors, 8);
    return Math.min(baseIntervalMs * factor, backoffMaxMs);
  }, [baseIntervalMs, consecutiveErrors, backoffFactor, backoffMaxMs]);

  const nextPollAtRef = React.useRef<number | null>(null);
  const [nextPollAt, setNextPollAt] = React.useState<number | null>(null);

  const setNext = React.useCallback((value: number | null) => {
    nextPollAtRef.current = value;
    setNextPollAt(value);
  }, []);

  React.useEffect(() => {
    if (!enabled || effectiveIntervalMs == null) {
      setNext(null);
      return;
    }
    setNext(Date.now() + effectiveIntervalMs);
  }, [enabled, effectiveIntervalMs, fetchedAt, setNext]);

  React.useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined') return;
    if (effectiveIntervalMs == null) return;

    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      if (pauseWhile) return;
      if (pauseOnHidden && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const next = nextPollAtRef.current;
      if (next == null) return;
      if (Date.now() < next) return;
      void refreshRef.current();
    };

    const id = window.setInterval(tick, POLL_RECHECK_MS);
    const onVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState !== 'visible') return;
      const next = nextPollAtRef.current;
      if (next == null) return;
      if (next - Date.now() > visibilityKickThresholdMs) {
        setNext(Date.now());
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, pauseOnHidden, pauseWhile, visibilityKickThresholdMs, effectiveIntervalMs, setNext]);

  return {
    ...baseFetch,
    enabled,
    setEnabled,
    consecutiveErrors,
    baseIntervalMs,
    effectiveIntervalMs,
    nextPollAt,
  };
}

/**
 * 共用 mutation helper：負責防連點、可中止、timeout、自動 loading 狀態。
 */
export function useSafeMutation() {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const inflightRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    return () => {
      inflightRef.current?.abort();
    };
  }, []);

  const run = React.useCallback(
    async <T,>(
      action: (signal: AbortSignal) => Promise<T>,
      opts?: { timeoutMs?: number; successMessage?: string },
    ): Promise<T | null> => {
      inflightRef.current?.abort();
      const controller = new AbortController();
      inflightRef.current = controller;
      const timer = setTimeout(() => controller.abort(), opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      setLoading(true);
      setError(null);
      setInfo(null);
      try {
        const result = await action(controller.signal);
        if (controller.signal.aborted) return null;
        if (opts?.successMessage) setInfo(opts.successMessage);
        return result;
      } catch (err) {
        if (controller.signal.aborted) {
          setError('操作逾時或被中止，請再試一次');
          return null;
        }
        setError(err instanceof Error ? err.message : String(err));
        return null;
      } finally {
        clearTimeout(timer);
        if (inflightRef.current === controller) inflightRef.current = null;
        setLoading(false);
      }
    },
    [],
  );

  const reset = React.useCallback(() => {
    setError(null);
    setInfo(null);
  }, []);

  return { loading, error, info, run, reset };
}
