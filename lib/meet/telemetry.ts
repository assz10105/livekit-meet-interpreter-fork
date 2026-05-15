/**
 * 會議顯示名稱（display name）相關 telemetry。
 *
 * 設計原則：
 * - 一律走 `console.info` / `console.warn` 以便本機 dev tools 直接看到。
 * - 若 `window.DD_LOGS?.logger?.info` 存在（datadog browser logs；沿用既有
 *   `@datadog/browser-logs` 套件，不再新增依賴），同時送一份結構化事件。
 * - **絕不送原始名稱字串**到任何遠端 logger（隱私），只送長度與 source。
 * - SSR / Node 測試環境不存在 `window` 時，整個函式都 noop，避免崩潰。
 */

export type MeetDisplayNameTelemetrySource = 'inline' | 'popover' | 'prejoin';

export const DISPLAY_NAME_UPDATED_EVENT = 'meet.display_name.updated';
export const DISPLAY_NAME_UPDATE_FAILED_EVENT = 'meet.display_name.update_failed';
export const DISPLAY_NAME_PREJOIN_SET_EVENT = 'meet.display_name.prejoin_set';

type DDLogsLike = {
  logger?: {
    info?: (message: string, attributes?: Record<string, unknown>) => void;
    warn?: (message: string, attributes?: Record<string, unknown>) => void;
  };
};

/**
 * 動態取 `window.DD_LOGS`，避免 import 期間 reference window；測試與 SSR 都安全。
 */
function getDDLogs(): DDLogsLike | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { DD_LOGS?: DDLogsLike };
  return w.DD_LOGS ?? null;
}

function safeUtf16Length(value: string | null | undefined): number {
  return typeof value === 'string' ? value.length : 0;
}

export function emitDisplayNameUpdated(args: {
  from: string;
  to: string;
  source: MeetDisplayNameTelemetrySource;
}): void {
  const length = safeUtf16Length(args.to);
  // eslint-disable-next-line no-console -- 本機 dev 工具觀察用，不會送遠端
  console.info('[meet] display name updated', {
    from: args.from,
    to: args.to,
    length,
    source: args.source,
  });
  const dd = getDDLogs();
  dd?.logger?.info?.(DISPLAY_NAME_UPDATED_EVENT, { source: args.source, length });
}

export function emitDisplayNameUpdateFailed(args: {
  error: string;
  source: MeetDisplayNameTelemetrySource;
}): void {
  // eslint-disable-next-line no-console -- 本機 dev 工具觀察用，不會送遠端
  console.warn('[meet] display name update failed', {
    error: args.error,
    source: args.source,
  });
  const dd = getDDLogs();
  dd?.logger?.warn?.(DISPLAY_NAME_UPDATE_FAILED_EVENT, {
    source: args.source,
    error: args.error,
  });
}

export function emitDisplayNamePreJoinSet(args: { length: number }): void {
  // eslint-disable-next-line no-console -- 本機 dev 工具觀察用，不會送遠端
  console.info('[meet] display name prejoin set', {
    length: args.length,
    source: 'prejoin',
  });
  const dd = getDDLogs();
  dd?.logger?.info?.(DISPLAY_NAME_PREJOIN_SET_EVENT, {
    source: 'prejoin' as const,
    length: args.length,
  });
}
