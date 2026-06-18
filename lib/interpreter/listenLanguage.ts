export const LISTEN_LANGUAGE_STORAGE_KEY = 'lk-interpreter-listen-language';

export type ListenLanguageCode = 'zh-TW' | 'en-US' | 'id-ID' | 'vi-VN';

export type ListenLanguageOption = {
  code: ListenLanguageCode;
  label: string;
  nativeLabel: string;
  openAiOutputLanguage: string;
  bcp47: string;
};

export const LISTEN_LANGUAGES: readonly ListenLanguageOption[] = [
  {
    code: 'zh-TW',
    label: '繁體中文',
    nativeLabel: '繁體中文',
    openAiOutputLanguage: 'zh',
    bcp47: 'zh-TW',
  },
  {
    code: 'en-US',
    label: '英文',
    nativeLabel: 'English',
    openAiOutputLanguage: 'en',
    bcp47: 'en-US',
  },
  {
    code: 'id-ID',
    label: '印尼文',
    nativeLabel: 'Bahasa Indonesia',
    openAiOutputLanguage: 'id',
    bcp47: 'id-ID',
  },
  {
    code: 'vi-VN',
    label: '越南文',
    nativeLabel: 'Tiếng Việt',
    openAiOutputLanguage: 'vi',
    bcp47: 'vi-VN',
  },
];

export const DEFAULT_LISTEN_LANGUAGE: ListenLanguageCode = 'id-ID';
export const PARTICIPANT_LISTEN_LANGUAGE_METADATA_KEY = 'interpreterListenLanguage';

// #103：說話端語言用「我說的」概念，與「我聽的」分流。
// 既有 listen 預設 id-ID（觀眾），speak 預設 zh-TW（多數 owner / 開發環境），
// 與 Agent env 的 `INTERPRETER_SOURCE_LANGUAGE` 預設保持一致。
export const SPEAK_LANGUAGE_STORAGE_KEY = 'lk-interpreter-speak-language';
export const DEFAULT_SPEAK_LANGUAGE: ListenLanguageCode = 'zh-TW';
export const PARTICIPANT_SPEAK_LANGUAGE_METADATA_KEY = 'interpreterSpeakLanguage';

const LISTEN_LANGUAGE_SET = new Set<string>(LISTEN_LANGUAGES.map((l) => l.code));

export function isListenLanguageCode(value: unknown): value is ListenLanguageCode {
  return typeof value === 'string' && LISTEN_LANGUAGE_SET.has(value);
}

export function normalizeListenLanguage(value: unknown): ListenLanguageCode {
  return isListenLanguageCode(value) ? value : DEFAULT_LISTEN_LANGUAGE;
}

// #103：speak 語言選項與 listen 共用同一份白名單；未來若需拆開選項，把這裡換成
// 獨立 SPEAK_LANGUAGES 即可。normalize/儲存格式刻意對齊 listen 版本，避免 metadata
// 解析時要走兩套規則。
export function normalizeSpeakLanguage(value: unknown): ListenLanguageCode {
  return isListenLanguageCode(value) ? value : DEFAULT_SPEAK_LANGUAGE;
}

function parseMetadata(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function getListenLanguageFromParticipantMetadata(
  raw: string | undefined,
): ListenLanguageCode {
  const metadata = parseMetadata(raw);
  return normalizeListenLanguage(metadata[PARTICIPANT_LISTEN_LANGUAGE_METADATA_KEY]);
}

export function withListenLanguageInParticipantMetadata(
  raw: string | undefined,
  listenLanguage: ListenLanguageCode,
): string {
  return JSON.stringify({
    ...parseMetadata(raw),
    [PARTICIPANT_LISTEN_LANGUAGE_METADATA_KEY]: listenLanguage,
  });
}

export function readStoredListenLanguage(): ListenLanguageCode {
  if (typeof window === 'undefined') return DEFAULT_LISTEN_LANGUAGE;
  return normalizeListenLanguage(window.localStorage.getItem(LISTEN_LANGUAGE_STORAGE_KEY));
}

export function writeStoredListenLanguage(listenLanguage: ListenLanguageCode): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LISTEN_LANGUAGE_STORAGE_KEY, listenLanguage);
}

// #103：speak 版本與 listen 版本對稱。預設值與 metadata key 不同，
// 但解析/正規化路徑共用同一份白名單以避免兩套規則。
export function getSpeakLanguageFromParticipantMetadata(
  raw: string | undefined,
): ListenLanguageCode {
  const metadata = parseMetadata(raw);
  return normalizeSpeakLanguage(metadata[PARTICIPANT_SPEAK_LANGUAGE_METADATA_KEY]);
}

export function withSpeakLanguageInParticipantMetadata(
  raw: string | undefined,
  speakLanguage: ListenLanguageCode,
): string {
  return JSON.stringify({
    ...parseMetadata(raw),
    [PARTICIPANT_SPEAK_LANGUAGE_METADATA_KEY]: speakLanguage,
  });
}

export function readStoredSpeakLanguage(): ListenLanguageCode {
  if (typeof window === 'undefined') return DEFAULT_SPEAK_LANGUAGE;
  return normalizeSpeakLanguage(window.localStorage.getItem(SPEAK_LANGUAGE_STORAGE_KEY));
}

export function writeStoredSpeakLanguage(speakLanguage: ListenLanguageCode): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SPEAK_LANGUAGE_STORAGE_KEY, speakLanguage);
}
