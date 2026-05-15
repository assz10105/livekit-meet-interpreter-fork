// @vitest-environment jsdom
import * as React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { useInterpreterMessages } from '@/hooks/useInterpreterMessages';
import {
  INTERPRETER_AGENT_PARTICIPANT_IDENTITY,
  INTERPRETER_TEXT_TOPIC,
  INTERPRETER_TRANSCRIPT_TOPIC,
  encodeInterpreterDataMessage,
  type InterpreterTextTranslationMessage,
  type InterpreterTranscriptFinalMessage,
} from '@/lib/interpreter/messages';

type DataReceivedHandler = (
  payload: Uint8Array,
  participant?: unknown,
  kind?: unknown,
  topic?: string,
) => void;

class FakeRoom {
  name = 'demo-room';
  localParticipant = {
    identity: 'self',
    name: '我自己',
    publishData: vi.fn().mockResolvedValue(undefined) as Mock<
      (data: Uint8Array, opts?: { reliable?: boolean; topic?: string }) => Promise<void>
    >,
  };
  private listeners: Map<string, DataReceivedHandler[]> = new Map();
  on(event: string, handler: DataReceivedHandler) {
    const list = this.listeners.get(event) ?? [];
    list.push(handler);
    this.listeners.set(event, list);
    return this;
  }
  off(event: string, handler: DataReceivedHandler) {
    const list = this.listeners.get(event) ?? [];
    this.listeners.set(
      event,
      list.filter((h) => h !== handler),
    );
    return this;
  }
  emitDataReceived(payload: Uint8Array, participant: unknown, topic: string) {
    const list = this.listeners.get('dataReceived') ?? [];
    for (const h of list) h(payload, participant, undefined, topic);
  }
}

type HookResult = ReturnType<typeof useInterpreterMessages>;

function HookProbe(props: {
  room: FakeRoom;
  onState: (state: HookResult) => void;
}) {
  const state = useInterpreterMessages(props.room as unknown as Parameters<typeof useInterpreterMessages>[0]);
  React.useEffect(() => {
    props.onState(state);
  });
  return null;
}

function buildTextTranslationMessage(
  overrides?: Partial<InterpreterTextTranslationMessage>,
): InterpreterTextTranslationMessage {
  return {
    version: 1,
    type: 'text.translation',
    id: 'text-incoming-1',
    roomId: 'demo-room',
    senderId: 'remote-user',
    senderName: '對方',
    sourceLanguage: 'zh-TW',
    targetLanguage: 'id-ID',
    detectedSourceLanguage: 'zh-TW',
    sourceText: '你好',
    translatedText: 'Halo',
    latencyMs: 500,
    createdAt: '2026-05-15T12:00:00.000Z',
    ...overrides,
  };
}

function buildFinalTranscriptMessage(
  overrides?: Partial<InterpreterTranscriptFinalMessage>,
): InterpreterTranscriptFinalMessage {
  return {
    version: 1,
    type: 'transcript.final',
    id: 'final-1',
    roomId: 'demo-room',
    speakerId: 'remote-speaker',
    speakerName: '說話者',
    sourceLanguage: 'zh-TW',
    targetLanguage: 'id-ID',
    sourceText: '我們開會吧',
    translatedText: 'Mari kita rapat',
    isFinal: true,
    latencyMs: 600,
    createdAt: '2026-05-15T12:00:00.000Z',
    ...overrides,
  };
}

describe('useInterpreterMessages — interpreter.text 訂閱', () => {
  let room: FakeRoom;
  let latest: HookResult | null;

  beforeEach(() => {
    room = new FakeRoom();
    latest = null;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function mount() {
    return render(<HookProbe room={room} onState={(s) => (latest = s)} />);
  }

  it('收到 interpreter.text 訊息會放進 textEntries 並依時間排序', async () => {
    mount();

    const earlier = buildTextTranslationMessage({
      id: 'text-1',
      createdAt: '2026-05-15T12:00:00.000Z',
    });
    const later = buildTextTranslationMessage({
      id: 'text-2',
      createdAt: '2026-05-15T12:01:00.000Z',
      sourceText: '稍晚的訊息',
      translatedText: 'Pesan kemudian',
    });

    await act(async () => {
      room.emitDataReceived(
        encodeInterpreterDataMessage(later),
        { identity: 'remote-user' },
        INTERPRETER_TEXT_TOPIC,
      );
      room.emitDataReceived(
        encodeInterpreterDataMessage(earlier),
        { identity: 'remote-user' },
        INTERPRETER_TEXT_TOPIC,
      );
    });

    expect(latest?.textEntries.length).toBe(2);
    expect(latest?.textEntries[0]?.id).toBe('text-1');
    expect(latest?.textEntries[1]?.id).toBe('text-2');
    expect(latest?.textEntries[0]?.type).toBe('text');
  });

  it('interpreter.text 訊息不會推進 finalEntries / partialEntry / agentLastSeenAt', async () => {
    mount();

    await act(async () => {
      room.emitDataReceived(
        encodeInterpreterDataMessage(buildTextTranslationMessage()),
        { identity: INTERPRETER_AGENT_PARTICIPANT_IDENTITY },
        INTERPRETER_TEXT_TOPIC,
      );
    });

    expect(latest?.finalEntries.length).toBe(0);
    expect(latest?.partialEntry).toBeNull();
    expect(latest?.agentLastSeenAt).toBeUndefined();
    expect(latest?.textEntries.length).toBe(1);
  });

  it('interpreter.transcript 仍會更新 finalEntries（既有行為不退化）', async () => {
    mount();

    await act(async () => {
      room.emitDataReceived(
        encodeInterpreterDataMessage(buildFinalTranscriptMessage()),
        { identity: INTERPRETER_AGENT_PARTICIPANT_IDENTITY },
        INTERPRETER_TRANSCRIPT_TOPIC,
      );
    });

    expect(latest?.finalEntries.length).toBe(1);
    expect(latest?.textEntries.length).toBe(0);
  });

  it('publishLocalTextTranslation 會 publishData 到 interpreter.text，並把結果加入本機 textEntries', async () => {
    mount();
    expect(typeof latest?.publishLocalTextTranslation).toBe('function');

    await act(async () => {
      await latest!.publishLocalTextTranslation({
        id: 'local-1',
        sourceLanguage: 'zh-TW',
        targetLanguage: 'id-ID',
        detectedSourceLanguage: 'zh-TW',
        sourceText: '出貨時間',
        translatedText: 'Waktu pengiriman',
        latencyMs: 700,
        createdAt: '2026-05-15T12:05:00.000Z',
      });
    });

    expect(room.localParticipant.publishData).toHaveBeenCalledTimes(1);
    const [, opts] = room.localParticipant.publishData.mock.calls[0]!;
    expect(opts?.topic).toBe(INTERPRETER_TEXT_TOPIC);
    expect(opts?.reliable).toBe(true);

    expect(latest?.textEntries.length).toBe(1);
    expect(latest?.textEntries[0]?.id).toBe('local-1');
    expect(latest?.textEntries[0]?.type).toBe('text');
    expect(latest?.textEntries[0]?.speakerName).toBe('我自己');
  });
});
