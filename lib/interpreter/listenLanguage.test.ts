import { describe, expect, it } from 'vitest';

import {
  DEFAULT_LISTEN_LANGUAGE,
  LISTEN_LANGUAGES,
  getListenLanguageFromParticipantMetadata,
  isListenLanguageCode,
  normalizeListenLanguage,
  withListenLanguageInParticipantMetadata,
} from '@/lib/interpreter/listenLanguage';

describe('listen language helpers', () => {
  it('定義第一階段允許的收聽語言白名單', () => {
    expect(LISTEN_LANGUAGES.map((l) => l.code)).toEqual(['zh-TW', 'en-US', 'id-ID', 'vi-VN']);
    expect(DEFAULT_LISTEN_LANGUAGE).toBe('id-ID');
    expect(isListenLanguageCode('en-US')).toBe(true);
    expect(isListenLanguageCode('ja-JP')).toBe(false);
  });

  it('normalizeListenLanguage 對未知值回到預設語言', () => {
    expect(normalizeListenLanguage('vi-VN')).toBe('vi-VN');
    expect(normalizeListenLanguage('')).toBe(DEFAULT_LISTEN_LANGUAGE);
    expect(normalizeListenLanguage(undefined)).toBe(DEFAULT_LISTEN_LANGUAGE);
    expect(normalizeListenLanguage('ja-JP')).toBe(DEFAULT_LISTEN_LANGUAGE);
  });

  it('從 participant metadata 讀取 interpreterListenLanguage，壞 JSON 或未知語言不會丟錯', () => {
    expect(getListenLanguageFromParticipantMetadata('{"interpreterListenLanguage":"en-US"}')).toBe(
      'en-US',
    );
    expect(getListenLanguageFromParticipantMetadata('{"interpreterListenLanguage":"ja-JP"}')).toBe(
      DEFAULT_LISTEN_LANGUAGE,
    );
    expect(getListenLanguageFromParticipantMetadata('{bad json')).toBe(DEFAULT_LISTEN_LANGUAGE);
    expect(getListenLanguageFromParticipantMetadata(undefined)).toBe(DEFAULT_LISTEN_LANGUAGE);
  });

  it('寫入收聽語言時保留既有 metadata 欄位', () => {
    const next = withListenLanguageInParticipantMetadata(
      JSON.stringify({ userId: 'u1', role: 'owner', displayName: '牛魔王' }),
      'vi-VN',
    );
    expect(JSON.parse(next)).toEqual({
      userId: 'u1',
      role: 'owner',
      displayName: '牛魔王',
      interpreterListenLanguage: 'vi-VN',
    });
  });
});
