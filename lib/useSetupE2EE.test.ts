import { describe, expect, it } from 'vitest';

import { DEFAULT_MEET_E2EE_PASSPHRASE, resolveE2EEPassphrase } from '@/lib/useSetupE2EE';

describe('resolveE2EEPassphrase', () => {
  it('uses the permanent default passphrase when no hash or env override is provided', () => {
    expect(resolveE2EEPassphrase({ hash: '', envPassphrase: '' })).toBe(
      DEFAULT_MEET_E2EE_PASSPHRASE,
    );
  });

  it('prefers the URL hash so existing invite links can override the room key', () => {
    expect(resolveE2EEPassphrase({ hash: 'custom%20room%20key', envPassphrase: 'env-key' })).toBe(
      'custom room key',
    );
  });

  it('uses the trimmed env passphrase when no URL hash is present', () => {
    expect(resolveE2EEPassphrase({ hash: '', envPassphrase: '  env-room-key  ' })).toBe(
      'env-room-key',
    );
  });
});
