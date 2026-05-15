'use client';

import * as React from 'react';
import { clampNumber, parseStoredNumber } from '@/lib/interpreter/layoutPreferences';

export function useResizablePanel(options: {
  storageKey: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
}) {
  const [width, setWidthState] = React.useState(() => {
    if (typeof window === 'undefined') return options.defaultWidth;
    try {
      return parseStoredNumber(
        window.localStorage.getItem(options.storageKey),
        options.defaultWidth,
        options.minWidth,
        options.maxWidth,
      );
    } catch {
      return options.defaultWidth;
    }
  });

  const setWidth = React.useCallback(
    (next: number) => {
      const clamped = clampNumber(next, options.minWidth, options.maxWidth);
      setWidthState(clamped);
      try {
        window.localStorage.setItem(options.storageKey, String(clamped));
      } catch {
        /* ignore storage failures */
      }
    },
    [options.maxWidth, options.minWidth, options.storageKey],
  );

  const startResize = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      event.preventDefault();
      const pointerId = event.pointerId;
      const target = event.currentTarget;
      const startX = event.clientX;
      const startWidth = width;

      target.setPointerCapture(pointerId);

      const onPointerMove = (moveEvent: PointerEvent) => {
        setWidth(startWidth + startX - moveEvent.clientX);
      };
      const onPointerUp = () => {
        target.releasePointerCapture(pointerId);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [setWidth, width],
  );

  return { width, setWidth, startResize };
}
