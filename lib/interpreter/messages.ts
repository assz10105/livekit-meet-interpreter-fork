/**
 * Interpreter 專用 data channel 訊息（版本化）。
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

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isWireStatus(v: unknown): v is InterpreterAgentWireStatus {
  return (
    v === 'offline' ||
    v === 'connecting' ||
    v === 'listening' ||
    v === 'translating' ||
    v === 'speaking' ||
    v === 'error'
  );
}

function readString(obj: Record<string, unknown>, key: string): string | undefined {
  const v = obj[key];
  return typeof v === 'string' ? v : undefined;
}

function readOptionalNumber(obj: Record<string, unknown>, key: string): number | undefined {
  const v = obj[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

export function decodeInterpreterDataMessage(raw: Uint8Array): ParseInterpreterMessageResult {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: false }).decode(raw);
  } catch {
    return { ok: false, error: 'decode_failed' };
  }
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
  if (!isRecord(data)) return { ok: false, error: 'not_object' };
  if (data.version !== INTERPRETER_MESSAGE_VERSION) return { ok: false, error: 'bad_version' };
  const type = data.type;
  if (type === 'transcript.partial' || type === 'transcript.final') {
    const id = readString(data, 'id');
    const roomId = readString(data, 'roomId');
    const speakerId = readString(data, 'speakerId');
    const speakerName = readString(data, 'speakerName');
    const sourceLanguage = readString(data, 'sourceLanguage');
    const targetLanguage = readString(data, 'targetLanguage');
    const sourceText = readString(data, 'sourceText');
    const translatedText = readString(data, 'translatedText');
    const createdAt = readString(data, 'createdAt');
    if (
      !id ||
      !roomId ||
      !speakerId ||
      !speakerName ||
      !sourceLanguage ||
      !targetLanguage ||
      sourceText === undefined ||
      translatedText === undefined ||
      !createdAt
    ) {
      return { ok: false, error: 'transcript_missing_fields' };
    }
    const latencyMs = readOptionalNumber(data, 'latencyMs');
    if (type === 'transcript.partial') {
      const msg: InterpreterTranscriptPartialMessage = {
        version: INTERPRETER_MESSAGE_VERSION,
        type: 'transcript.partial',
        id,
        roomId,
        speakerId,
        speakerName,
        sourceLanguage,
        targetLanguage,
        sourceText,
        translatedText,
        isFinal: false,
        latencyMs,
        createdAt,
      };
      return { ok: true, message: msg };
    }
    const msg: InterpreterTranscriptFinalMessage = {
      version: INTERPRETER_MESSAGE_VERSION,
      type: 'transcript.final',
      id,
      roomId,
      speakerId,
      speakerName,
      sourceLanguage,
      targetLanguage,
      sourceText,
      translatedText,
      isFinal: true,
      latencyMs,
      createdAt,
    };
    return { ok: true, message: msg };
  }
  if (type === 'agent.status') {
    const status = data.status;
    if (!isWireStatus(status)) return { ok: false, error: 'bad_agent_status' };
    const createdAt = readString(data, 'createdAt');
    if (!createdAt) return { ok: false, error: 'agent_status_missing_createdAt' };
    const message = readString(data, 'message');
    const msg: InterpreterAgentStatusMessage = {
      version: INTERPRETER_MESSAGE_VERSION,
      type: 'agent.status',
      status,
      message,
      createdAt,
    };
    return { ok: true, message: msg };
  }
  return { ok: false, error: 'unknown_type' };
}

export function encodeInterpreterDataMessage(message: InterpreterDataMessageV1): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(message));
}
