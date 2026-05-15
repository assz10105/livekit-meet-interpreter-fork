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

const LISTEN_LANGUAGE_SET = new Set<string>(LISTEN_LANGUAGES.map((l) => l.code));

export function isListenLanguageCode(value: unknown): value is ListenLanguageCode {
  return typeof value === 'string' && LISTEN_LANGUAGE_SET.has(value);
}

export function normalizeListenLanguage(value: unknown): ListenLanguageCode {
  return isListenLanguageCode(value) ? value : DEFAULT_LISTEN_LANGUAGE;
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
