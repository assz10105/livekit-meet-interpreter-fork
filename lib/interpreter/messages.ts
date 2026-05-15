/**
 * Interpreter 專用 data channel 訊息（版本化）。
 */

export const INTERPRETER_TRANSCRIPT_TOPIC = 'interpreter.transcript';
export const INTERPRETER_STATUS_TOPIC = 'interpreter.status';
/** 打字翻譯獨立 topic；不可與 transcript 混用，避免汙染語音字幕。 */
export const INTERPRETER_TEXT_TOPIC = 'interpreter.text';

/** text.translation 允許的 source 語言碼（auto 表示讓伺服器偵測）。 */
export type InterpreterTextSourceLanguage = 'zh-TW' | 'id-ID' | 'auto';
/** text.translation 允許的 target 語言碼（不接受 auto）。 */
export type InterpreterTextTargetLanguage = 'zh-TW' | 'id-ID';

const TEXT_SOURCE_LANGUAGES: ReadonlySet<InterpreterTextSourceLanguage> = new Set([
  'zh-TW',
  'id-ID',
  'auto',
]);
const TEXT_TARGET_LANGUAGES: ReadonlySet<InterpreterTextTargetLanguage> = new Set([
  'zh-TW',
  'id-ID',
]);

export const INTERPRETER_TEXT_SOURCE_MAX_LENGTH = 500;
export const INTERPRETER_TEXT_TRANSLATED_MAX_LENGTH = 2000;

function isTextSourceLanguage(v: unknown): v is InterpreterTextSourceLanguage {
  return typeof v === 'string' && TEXT_SOURCE_LANGUAGES.has(v as InterpreterTextSourceLanguage);
}

function isTextTargetLanguage(v: unknown): v is InterpreterTextTargetLanguage {
  return typeof v === 'string' && TEXT_TARGET_LANGUAGES.has(v as InterpreterTextTargetLanguage);
}

export function isInterpreterTextTargetLanguage(
  value: unknown,
): value is InterpreterTextTargetLanguage {
  return isTextTargetLanguage(value);
}

/** LiveKit participant.identity：後端 translator agent 連線身分（健康度僅以此來源更新）。 */
export const INTERPRETER_AGENT_PARTICIPANT_IDENTITY = 'translator-agent';

export function isInterpreterAgentParticipant(participant: unknown): boolean {
  if (typeof participant !== 'object' || participant === null) return false;
  const identity = (participant as { identity?: unknown }).identity;
  return identity === INTERPRETER_AGENT_PARTICIPANT_IDENTITY;
}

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

/**
 * #87：AI 面板「打字翻譯」用獨立 data channel topic（{@link INTERPRETER_TEXT_TOPIC}）。
 * 與 transcript / agent.status 分流，避免汙染既有語音字幕邏輯與 agentLastSeenAt 健康度。
 */
export type InterpreterTextTranslationMessage = {
  version: typeof INTERPRETER_MESSAGE_VERSION;
  type: 'text.translation';
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  /** 使用者送出當下選的方向；auto 表示交由 server 偵測。 */
  sourceLanguage: InterpreterTextSourceLanguage;
  /** 翻譯目標語言（不接受 auto）。 */
  targetLanguage: InterpreterTextTargetLanguage;
  /** server 端真正偵測或回填的來源語言；非 auto 時等於 sourceLanguage。 */
  detectedSourceLanguage: InterpreterTextTargetLanguage;
  sourceText: string;
  translatedText: string;
  latencyMs?: number;
  createdAt: string;
};

export type InterpreterDataMessageV1 =
  | InterpreterTranscriptPartialMessage
  | InterpreterTranscriptFinalMessage
  | InterpreterAgentStatusMessage
  | InterpreterTextTranslationMessage;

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
  if (type === 'text.translation') {
    const id = readString(data, 'id');
    const roomId = readString(data, 'roomId');
    const senderId = readString(data, 'senderId');
    const senderName = readString(data, 'senderName');
    const sourceText = readString(data, 'sourceText');
    const translatedText = readString(data, 'translatedText');
    const createdAt = readString(data, 'createdAt');
    if (
      !id ||
      !roomId ||
      !senderId ||
      !senderName ||
      sourceText === undefined ||
      translatedText === undefined ||
      !createdAt ||
      data.sourceLanguage === undefined ||
      data.targetLanguage === undefined ||
      data.detectedSourceLanguage === undefined
    ) {
      return { ok: false, error: 'text_translation_missing_fields' };
    }
    if (
      !isTextSourceLanguage(data.sourceLanguage) ||
      !isTextTargetLanguage(data.targetLanguage) ||
      !isTextTargetLanguage(data.detectedSourceLanguage)
    ) {
      return { ok: false, error: 'text_translation_bad_language' };
    }
    if (sourceText.length > INTERPRETER_TEXT_SOURCE_MAX_LENGTH) {
      return { ok: false, error: 'text_translation_too_long' };
    }
    if (translatedText.length > INTERPRETER_TEXT_TRANSLATED_MAX_LENGTH) {
      return { ok: false, error: 'text_translation_too_long' };
    }
    const latencyMs = readOptionalNumber(data, 'latencyMs');
    const msg: InterpreterTextTranslationMessage = {
      version: INTERPRETER_MESSAGE_VERSION,
      type: 'text.translation',
      id,
      roomId,
      senderId,
      senderName,
      sourceLanguage: data.sourceLanguage,
      targetLanguage: data.targetLanguage,
      detectedSourceLanguage: data.detectedSourceLanguage,
      sourceText,
      translatedText,
      latencyMs,
      createdAt,
    };
    return { ok: true, message: msg };
  }
  return { ok: false, error: 'unknown_type' };
}

export function encodeInterpreterDataMessage(message: InterpreterDataMessageV1): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(message));
}
