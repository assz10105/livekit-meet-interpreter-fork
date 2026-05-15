import { decodePassphrase } from './client-utils';
import React from 'react';

export const DEFAULT_MEET_E2EE_PASSPHRASE = 'openclaw-meet-fixed-room-e2ee-v1';

export function resolveE2EEPassphrase(input?: {
  hash?: string;
  envPassphrase?: string | null;
  defaultPassphrase?: string;
}): string {
  const hash =
    input?.hash ??
    (typeof window !== 'undefined' ? window.location.hash.substring(1) : '');
  if (hash.trim()) {
    return decodePassphrase(hash.trim());
  }

  const envPassphrase =
    input?.envPassphrase ??
    process.env.NEXT_PUBLIC_MEET_E2EE_PASSPHRASE ??
    process.env.NEXT_PUBLIC_E2EE_PASSPHRASE ??
    '';
  if (envPassphrase.trim()) {
    return envPassphrase.trim();
  }

  return input?.defaultPassphrase ?? DEFAULT_MEET_E2EE_PASSPHRASE;
}

export function useSetupE2EE() {
  const e2eePassphrase = React.useMemo(() => resolveE2EEPassphrase(), []);

  const worker: Worker | undefined = React.useMemo(
    () =>
      typeof window !== 'undefined' && e2eePassphrase
        ? new Worker(new URL('livekit-client/e2ee-worker', import.meta.url))
        : undefined,
    [e2eePassphrase],
  );

  React.useEffect(() => {
    return () => {
      worker?.terminate();
    };
  }, [worker]);

  return { worker, e2eePassphrase };
}
