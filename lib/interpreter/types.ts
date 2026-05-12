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
}
