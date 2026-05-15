'use client';

import * as React from 'react';
import { RoomEvent, type Room } from 'livekit-client';
import type { TextTranslationEntry, TranscriptEntry } from '@/lib/interpreter/types';
import {
  decodeInterpreterDataMessage,
  encodeInterpreterDataMessage,
  INTERPRETER_STATUS_TOPIC,
  INTERPRETER_TEXT_TOPIC,
  INTERPRETER_TRANSCRIPT_TOPIC,
  isInterpreterAgentParticipant,
  type InterpreterAgentStatusMessage,
  type InterpreterAgentWireStatus,
  type InterpreterDataMessageV1,
  type InterpreterTextTranslationMessage,
  type InterpreterTranscriptFinalMessage,
  type InterpreterTranscriptPartialMessage,
} from '@/lib/interpreter/messages';

function wireMessageToEntry(
  m: InterpreterTranscriptPartialMessage | InterpreterTranscriptFinalMessage,
): TranscriptEntry {
  const ts = Date.parse(m.createdAt);
  return {
    id: m.id,
    roomId: m.roomId,
    speakerId: m.speakerId,
    speakerName: m.speakerName,
    sourceLanguage: m.sourceLanguage,
    targetLanguage: m.targetLanguage,
    sourceText: m.sourceText,
    translatedText: m.translatedText,
    isFinal: m.type === 'transcript.final',
    latencyMs: m.latencyMs,
    createdAt: Number.isFinite(ts) ? ts : Date.now(),
    type: 'voice',
  };
}

function wireTextMessageToEntry(m: InterpreterTextTranslationMessage): TextTranslationEntry {
  const ts = Date.parse(m.createdAt);
  return {
    id: m.id,
    roomId: m.roomId,
    speakerId: m.senderId,
    speakerName: m.senderName,
    sourceLanguage: m.sourceLanguage,
    targetLanguage: m.targetLanguage,
    detectedSourceLanguage: m.detectedSourceLanguage,
    sourceText: m.sourceText,
    translatedText: m.translatedText,
    latencyMs: m.latencyMs,
    createdAt: Number.isFinite(ts) ? ts : Date.now(),
    type: 'text',
  };
}

/**
 * #87：呼叫 `publishLocalTextTranslation` 的入參——已含 server 翻譯結果，
 * hook 內負責補 sender 資訊與 LiveKit publishData。
 */
export type PublishLocalTextTranslationInput = {
  id: string;
  sourceLanguage: 'zh-TW' | 'id-ID' | 'auto';
  targetLanguage: 'zh-TW' | 'id-ID';
  detectedSourceLanguage: 'zh-TW' | 'id-ID';
  sourceText: string;
  translatedText: string;
  latencyMs?: number;
  createdAt: string;
};

export function useInterpreterMessages(room: Room | undefined) {
  const [finalEntries, setFinalEntries] = React.useState<TranscriptEntry[]>([]);
  const [partialEntry, setPartialEntry] = React.useState<TranscriptEntry | null>(null);
  const [agentWireStatus, setAgentWireStatus] = React.useState<InterpreterAgentWireStatus | undefined>(
    undefined,
  );
  const [agentStatusDetail, setAgentStatusDetail] = React.useState<string | undefined>(undefined);
  /** 僅在 `participant.identity === translator-agent` 且成功解析訊息時更新，供 UI 顯示 Agent 連線健康度。 */
  const [agentLastSeenAt, setAgentLastSeenAt] = React.useState<number | undefined>(undefined);
  /** #87：打字翻譯 entries（與語音字幕分流，不影響 finalEntries / agentLastSeenAt）。 */
  const [textEntries, setTextEntries] = React.useState<TextTranslationEntry[]>([]);

  const latestFinalEntry = React.useMemo(() => {
    if (finalEntries.length === 0) return undefined;
    return finalEntries.reduce((best, cur) => (cur.createdAt >= best.createdAt ? cur : best), finalEntries[0]);
  }, [finalEntries]);

  React.useEffect(() => {
    if (!room) return;

    const onData = (
      payload: Uint8Array,
      _participant?: unknown,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (
        topic !== INTERPRETER_TRANSCRIPT_TOPIC &&
        topic !== INTERPRETER_STATUS_TOPIC &&
        topic !== INTERPRETER_TEXT_TOPIC
      ) {
        return;
      }
      const parsed = decodeInterpreterDataMessage(payload);
      if (!parsed.ok) {
        console.warn('[interpreter] 無法解析 data message:', parsed.error);
        return;
      }
      const msg: InterpreterDataMessageV1 = parsed.message;
      // #87：打字翻譯不應觸發 agentLastSeenAt（agent 健康度只看 translator-agent 的語音流）。
      if (msg.type !== 'text.translation' && isInterpreterAgentParticipant(_participant)) {
        setAgentLastSeenAt(Date.now());
      }
      if (msg.type === 'transcript.partial') {
        setPartialEntry(wireMessageToEntry(msg));
        return;
      }
      if (msg.type === 'transcript.final') {
        setPartialEntry(null);
        setFinalEntries((prev) => {
          const entry = wireMessageToEntry(msg);
          if (prev.some((e) => e.id === entry.id)) return prev;
          return [...prev, entry].sort((a, b) => a.createdAt - b.createdAt);
        });
        return;
      }
      if (msg.type === 'agent.status') {
        const st = msg as InterpreterAgentStatusMessage;
        setAgentWireStatus(st.status);
        setAgentStatusDetail(st.message);
        return;
      }
      if (msg.type === 'text.translation') {
        setTextEntries((prev) => {
          const entry = wireTextMessageToEntry(msg);
          if (prev.some((e) => e.id === entry.id)) return prev;
          return [...prev, entry].sort((a, b) => a.createdAt - b.createdAt);
        });
      }
    };

    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room]);

  const clearLocalDisplay = React.useCallback(() => {
    setFinalEntries([]);
    setPartialEntry(null);
    setTextEntries([]);
  }, []);

  const publishLocalTextTranslation = React.useCallback(
    async (input: PublishLocalTextTranslationInput): Promise<void> => {
      if (!room?.name) return;
      const local = room.localParticipant;
      const senderId = local.identity || 'unknown';
      const senderName = local.name?.trim() || senderId;
      const message: InterpreterTextTranslationMessage = {
        version: 1,
        type: 'text.translation',
        id: input.id,
        roomId: room.name,
        senderId,
        senderName,
        sourceLanguage: input.sourceLanguage,
        targetLanguage: input.targetLanguage,
        detectedSourceLanguage: input.detectedSourceLanguage,
        sourceText: input.sourceText,
        translatedText: input.translatedText,
        latencyMs: input.latencyMs,
        createdAt: input.createdAt,
      };
      try {
        await local.publishData(encodeInterpreterDataMessage(message), {
          reliable: true,
          topic: INTERPRETER_TEXT_TOPIC,
        });
      } catch (err) {
        console.warn(
          '[interpreter] 廣播打字翻譯失敗（僅本機保留）',
          err instanceof Error ? err.message : err,
        );
      }
      setTextEntries((prev) => {
        const entry = wireTextMessageToEntry(message);
        if (prev.some((e) => e.id === entry.id)) return prev;
        return [...prev, entry].sort((a, b) => a.createdAt - b.createdAt);
      });
    },
    [room],
  );

  const publishTestTranscriptFinal = React.useCallback(async () => {
    if (!room?.name) return;
    const local = room.localParticipant;
    const now = new Date().toISOString();
    const msg: InterpreterTranscriptFinalMessage = {
      version: 1,
      type: 'transcript.final',
      id: crypto.randomUUID(),
      roomId: room.name,
      speakerId: local.identity,
      speakerName: local.name || local.identity,
      sourceLanguage: 'zh-TW',
      targetLanguage: 'id-ID',
      sourceText: '今天我們要確認出貨時間。',
      translatedText: 'Hari ini kita perlu memastikan waktu pengiriman.',
      isFinal: true,
      latencyMs: 900,
      createdAt: now,
    };
    await local.publishData(encodeInterpreterDataMessage(msg), {
      reliable: true,
      topic: INTERPRETER_TRANSCRIPT_TOPIC,
    }).catch((err: unknown) => {
      console.warn('[interpreter] 發送測試字幕失敗', err instanceof Error ? err.message : err);
    });
  }, [room]);

  const statusCycleRef = React.useRef(0);
  const publishTestAgentStatuses = React.useCallback(async () => {
    if (!room) return;
    const local = room.localParticipant;
    const seq: InterpreterAgentWireStatus[] = ['listening', 'translating', 'speaking', 'error'];
    const idx = statusCycleRef.current % seq.length;
    statusCycleRef.current += 1;
    const status = seq[idx]!;
    const now = new Date().toISOString();
    const msg = {
      version: 1 as const,
      type: 'agent.status' as const,
      status,
      message: `測試狀態：${status}`,
      createdAt: now,
    };
    await local.publishData(encodeInterpreterDataMessage(msg), {
      reliable: true,
      topic: INTERPRETER_STATUS_TOPIC,
    }).catch((err: unknown) => {
      console.warn('[interpreter] 發送 AI 狀態失敗', err instanceof Error ? err.message : err);
    });
  }, [room]);

  return {
    finalEntries,
    partialEntry,
    latestFinalEntry,
    /** SubtitleBar：partial 優先，否則最新 final */
    subtitleEntry: partialEntry ?? latestFinalEntry,
    agentWireStatus,
    agentStatusDetail,
    agentLastSeenAt,
    /** #87：打字翻譯訊息（與字幕完全分流）。 */
    textEntries,
    /** #87：呼叫 server-side OpenAI 後再廣播一筆 text.translation；本機立即顯示。 */
    publishLocalTextTranslation,
    clearLocalDisplay,
    publishTestTranscriptFinal,
    publishTestAgentStatuses,
  };
}
