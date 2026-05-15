/**
 * 共用「會議顯示名稱」設定：負責 localStorage 持久化、長度限制與 fallback。
 *
 * - PreJoin 與會議中即時改名 UI 都會經過 `MEET_DISPLAY_NAME_STORAGE_KEY`，避免兩處硬寫 key。
 * - 後端 `app/api/connection-details/route.ts` 也用同一個上限（40 字）作為 token name 守門。
 */

export const MEET_DISPLAY_NAME_STORAGE_KEY = 'lk-meet-display-name';
export const MEET_DISPLAY_NAME_MAX_LENGTH = 40;

/** 取出 trim + 截斷後的顯示名；空字串會回傳空字串，由呼叫端決定是否 fallback。 */
export function sanitizeDisplayName(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, MEET_DISPLAY_NAME_MAX_LENGTH);
}

/** 從 localStorage 讀回上次使用者輸入的會議顯示名（已 trim）。SSR 期間回空字串。 */
export function readStoredMeetDisplayName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return sanitizeDisplayName(window.localStorage.getItem(MEET_DISPLAY_NAME_STORAGE_KEY));
  } catch {
    return '';
  }
}

/** 寫回會議顯示名；空字串會直接清掉，避免下次自動帶空值。 */
export function writeStoredMeetDisplayName(value: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = sanitizeDisplayName(value);
    if (trimmed.length === 0) {
      window.localStorage.removeItem(MEET_DISPLAY_NAME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(MEET_DISPLAY_NAME_STORAGE_KEY, trimmed);
    }
  } catch {
    /* ignore quota / privacy mode errors */
  }
}
