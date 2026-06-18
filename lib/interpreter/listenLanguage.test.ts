import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_LISTEN_LANGUAGE,
  DEFAULT_SPEAK_LANGUAGE,
  LISTEN_LANGUAGES,
  PARTICIPANT_SPEAK_LANGUAGE_METADATA_KEY,
  SPEAK_LANGUAGE_STORAGE_KEY,
  getListenLanguageFromParticipantMetadata,
  getSpeakLanguageFromParticipantMetadata,
  isListenLanguageCode,
  normalizeListenLanguage,
  normalizeSpeakLanguage,
  readStoredSpeakLanguage,
  withListenLanguageInParticipantMetadata,
  withSpeakLanguageInParticipantMetadata,
  writeStoredSpeakLanguage,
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

// #103：speak 語言（我說的）helpers 與 listen 對稱；測試確保兩條 metadata path 分流，
// localStorage key 不同、預設語言不同、white list 共用。
describe('speak language helpers', () => {
  // jsdom 環境才會有 window；用環境守衛而不是 // @vitest-environment jsdom（這個 spec 主體是 node）
  const hasWindow = typeof window !== 'undefined';

  beforeEach(() => {
    if (hasWindow) window.localStorage.clear();
  });

  afterEach(() => {
    if (hasWindow) window.localStorage.clear();
  });

  it('預設語言為 zh-TW（與 Agent INTERPRETER_SOURCE_LANGUAGE 對齊）', () => {
    expect(DEFAULT_SPEAK_LANGUAGE).toBe('zh-TW');
    expect(PARTICIPANT_SPEAK_LANGUAGE_METADATA_KEY).toBe('interpreterSpeakLanguage');
    expect(SPEAK_LANGUAGE_STORAGE_KEY).toBe('lk-interpreter-speak-language');
  });

  it('normalizeSpeakLanguage 對未知值與 listen 共用白名單但 fallback 到 speak 預設', () => {
    expect(normalizeSpeakLanguage('id-ID')).toBe('id-ID');
    expect(normalizeSpeakLanguage('')).toBe(DEFAULT_SPEAK_LANGUAGE);
    expect(normalizeSpeakLanguage(undefined)).toBe(DEFAULT_SPEAK_LANGUAGE);
    expect(normalizeSpeakLanguage('ja-JP')).toBe(DEFAULT_SPEAK_LANGUAGE);
    expect(isListenLanguageCode('zh-TW')).toBe(true);
  });

  it('從 participant metadata 讀 interpreterSpeakLanguage，與 listen 完全分流', () => {
    const raw = JSON.stringify({
      interpreterListenLanguage: 'vi-VN',
      interpreterSpeakLanguage: 'id-ID',
      userId: 'u1',
    });
    expect(getSpeakLanguageFromParticipantMetadata(raw)).toBe('id-ID');
    expect(getListenLanguageFromParticipantMetadata(raw)).toBe('vi-VN');
    expect(getSpeakLanguageFromParticipantMetadata('{bad json')).toBe(DEFAULT_SPEAK_LANGUAGE);
    expect(getSpeakLanguageFromParticipantMetadata(undefined)).toBe(DEFAULT_SPEAK_LANGUAGE);
  });

  it('寫入「我說的」語言時保留 listen 欄位與其他 metadata', () => {
    const next = withSpeakLanguageInParticipantMetadata(
      JSON.stringify({
        userId: 'u1',
        role: 'owner',
        displayName: '阿牛',
        interpreterListenLanguage: 'vi-VN',
      }),
      'id-ID',
    );
    expect(JSON.parse(next)).toEqual({
      userId: 'u1',
      role: 'owner',
      displayName: '阿牛',
      interpreterListenLanguage: 'vi-VN',
      interpreterSpeakLanguage: 'id-ID',
    });
  });

  it.skipIf(!hasWindow)('readStoredSpeakLanguage round-trip 與 listen storage key 不衝突', () => {
    writeStoredSpeakLanguage('id-ID');
    expect(window.localStorage.getItem(SPEAK_LANGUAGE_STORAGE_KEY)).toBe('id-ID');
    expect(window.localStorage.getItem('lk-interpreter-listen-language')).toBeNull();
    expect(readStoredSpeakLanguage()).toBe('id-ID');
  });

  it('語言列表共用 LISTEN_LANGUAGES，MVP 內含 zh-TW 與 id-ID', () => {
    const codes = LISTEN_LANGUAGES.map((l) => l.code);
    expect(codes).toContain('zh-TW');
    expect(codes).toContain('id-ID');
  });
});
