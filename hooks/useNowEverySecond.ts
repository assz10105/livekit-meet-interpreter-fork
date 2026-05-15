'use client';

import * as React from 'react';

/**
 * 每秒更新一次的 client clock，用於「X 秒前」等相對時間顯示。
 * 僅在瀏覽器 `window` 存在時啟動 interval，避免 SSR 無效計時器。
 */
export function useNowEverySecond(): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}
