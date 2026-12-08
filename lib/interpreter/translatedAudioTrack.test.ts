import { describe, expect, it } from 'vitest';

import {
  parseTranslatedTrackTargetIso,
  shouldPlayTranslatedTrackForListen,
  trackRefIsTranslatedAudio,
  translatedAudioTrackName,
} from '@/lib/interpreter/translatedAudioTrack';

describe('translatedAudioTrack', () => {
  it('track name 含 target iso', () => {
    expect(translatedAudioTrackName('id')).toBe('translated-out-id');
    expect(translatedAudioTrackName('zh')).toBe('translated-out-zh');
  });

  it('parseTranslatedTrackTargetIso', () => {
    expect(parseTranslatedTrackTargetIso('translated-out-id')).toBe('id');
    expect(parseTranslatedTrackTargetIso('translated-out')).toBeNull();
  });

  it('listen id 只播 id 軌', () => {
    const probe = { trackName: 'translated-out-zh', participant: { identity: 'translator-agent' } };
    expect(trackRefIsTranslatedAudio(probe)).toBe(true);
    expect(shouldPlayTranslatedTrackForListen('id-ID', probe)).toBe(false);
    expect(shouldPlayTranslatedTrackForListen('zh-TW', probe)).toBe(true);
  });

  it('listen id 播 id 軌', () => {
    const probe = { trackName: 'translated-out-id', participant: { identity: 'translator-agent' } };
    expect(shouldPlayTranslatedTrackForListen('id-ID', probe)).toBe(true);
    expect(shouldPlayTranslatedTrackForListen('zh-TW', probe)).toBe(false);
  });
});
