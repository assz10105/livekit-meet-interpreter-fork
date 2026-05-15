/**
 * Interpreter UI / data channel 共用型別（階段 9+）。
 * 不與 LiveKit human chat 訊息混用。
 */

export type InterpreterStatus =
  | 'disabled'
  | 'offline'
  | 'connecting'
  | 'listening'
  | 'translating'
  | 'speaking'
  | 'error';

/** 逐字稿條目來源類型；舊資料未帶此欄位視為 voice。 */
export type TranscriptEntryType = 'voice' | 'text';

export interface TranscriptEntry {
  id: string;
  roomId: string;
  speakerId: string;
  speakerName: string;
  sourceLanguage: string;
  targetLanguage: string;
  sourceText: string;
  translatedText: string;
  isFinal: boolean;
  latencyMs?: number;
  createdAt: number;
  /** 預設視為 voice；text 表示來自 #87 AI 面板「打字翻譯」。 */
  type?: TranscriptEntryType;
}

/**
 * #87：打字翻譯 UI 用的 entry。與 TranscriptEntry 結構接近但獨立，避免被
 * 字幕／逐字稿 UI 預設邏輯覆蓋。`type` 永遠是 'text'。
 */
export interface TextTranslationEntry {
  id: string;
  roomId: string;
  speakerId: string;
  speakerName: string;
  /** 使用者送出當下選的方向；可為 'auto'。 */
  sourceLanguage: 'zh-TW' | 'id-ID' | 'auto';
  targetLanguage: 'zh-TW' | 'id-ID';
  detectedSourceLanguage: 'zh-TW' | 'id-ID';
  sourceText: string;
  translatedText: string;
  latencyMs?: number;
  createdAt: number;
  type: 'text';
}
