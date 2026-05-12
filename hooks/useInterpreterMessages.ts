'use client';

import * as React from 'react';
import { RoomEvent, type Room } from 'livekit-client';
import type { TranscriptEntry } from '@/lib/interpreter/types';
import {
  decodeInterpreterDataMessage,
  encodeInterpreterDataMessage,
  INTERPRETER_STATUS_TOPIC,
  INTERPRETER_TRANSCRIPT_TOPIC,
  type InterpreterAgentStatusMessage,
  type InterpreterAgentWireStatus,
  type InterpreterDataMessageV1,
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
  };
}

export function useInterpreterMessages(room: Room | undefined) {
  const [finalEntries, setFinalEntries] = React.useState<TranscriptEntry[]>([]);
  const [partialEntry, setPartialEntry] = React.useState<TranscriptEntry | null>(null);
  const [agentWireStatus, setAgentWireStatus] = React.useState<InterpreterAgentWireStatus | undefined>(
    undefined,
  );
  const [agentStatusDetail, setAgentStatusDetail] = React.useState<string | undefined>(undefined);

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
      if (topic !== INTERPRETER_TRANSCRIPT_TOPIC && topic !== INTERPRETER_STATUS_TOPIC) {
        return;
      }
      const parsed = decodeInterpreterDataMessage(payload);
      if (!parsed.ok) {
        console.warn('[interpreter] 無法解析 data message:', parsed.error);
        return;
      }
      const msg: InterpreterDataMessageV1 = parsed.message;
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
  }, []);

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
    clearLocalDisplay,
    publishTestTranscriptFinal,
    publishTestAgentStatuses,
  };
}
