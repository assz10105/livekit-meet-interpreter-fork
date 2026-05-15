'use client';

import * as React from 'react';

export function useLocalStoragePreference<T extends string>(
  key: string,
  defaultValue: T,
  allowedValues: readonly T[],
): [T, (value: T) => void] {
  const [value, setValue] = React.useState<T>(() => {
    if (typeof window === 'undefined') return defaultValue;
    try {
      const stored = window.localStorage.getItem(key) as T | null;
      return stored && allowedValues.includes(stored) ? stored : defaultValue;
    } catch {
      return defaultValue;
    }
  });

  const save = React.useCallback(
    (next: T) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        /* ignore storage failures */
      }
    },
    [key],
  );

  return [value, save];
}
