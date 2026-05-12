/**
 * Interpreter 專用 data channel 訊息（版本化）。
 * 階段 9A：僅型別與 placeholder parser；真正解析在階段 10 擴充。
 */

export const INTERPRETER_TRANSCRIPT_TOPIC = 'interpreter.transcript';
export const INTERPRETER_STATUS_TOPIC = 'interpreter.status';

export const INTERPRETER_MESSAGE_VERSION = 1 as const;

export type InterpreterTranscriptPartialMessage = {
  version: typeof INTERPRETER_MESSAGE_VERSION;
  type: 'transcript.partial';
  id: string;
  roomId: string;
  speakerId: string;
  speakerName: string;
  sourceLanguage: string;
  targetLanguage: string;
  sourceText: string;
  translatedText: string;
  isFinal: false;
  latencyMs?: number;
  createdAt: string;
};

export type InterpreterTranscriptFinalMessage = {
  version: typeof INTERPRETER_MESSAGE_VERSION;
  type: 'transcript.final';
  id: string;
  roomId: string;
  speakerId: string;
  speakerName: string;
  sourceLanguage: string;
  targetLanguage: string;
  sourceText: string;
  translatedText: string;
  isFinal: true;
  latencyMs?: number;
  createdAt: string;
};

/** data channel `agent.status` 允許的值（與階段 10 規格一致） */
export type InterpreterAgentWireStatus =
  | 'offline'
  | 'connecting'
  | 'listening'
  | 'translating'
  | 'speaking'
  | 'error';

export type InterpreterAgentStatusMessage = {
  version: typeof INTERPRETER_MESSAGE_VERSION;
  type: 'agent.status';
  status: InterpreterAgentWireStatus;
  message?: string;
  createdAt: string;
};

export type InterpreterDataMessageV1 =
  | InterpreterTranscriptPartialMessage
  | InterpreterTranscriptFinalMessage
  | InterpreterAgentStatusMessage;

export type ParseInterpreterMessageResult =
  | { ok: true; message: InterpreterDataMessageV1 }
  | { ok: false; error: string };

/** 階段 9A：不解析 payload，僅保留介面。 */
export function parseInterpreterDataMessagePlaceholder(_raw: Uint8Array): ParseInterpreterMessageResult {
  return { ok: false, error: 'not_implemented_until_phase_10' };
}
