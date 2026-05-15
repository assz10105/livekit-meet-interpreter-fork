import { describe, expect, it } from 'vitest';

import {
  INTERPRETER_TEXT_TOPIC,
  decodeInterpreterDataMessage,
  encodeInterpreterDataMessage,
  type InterpreterTextTranslationMessage,
} from '@/lib/interpreter/messages';

const TEXT_TOPIC = 'interpreter.text';

function buildValidMessage(
  overrides?: Partial<InterpreterTextTranslationMessage>,
): InterpreterTextTranslationMessage {
  return {
    version: 1,
    type: 'text.translation',
    id: 'text-1',
    roomId: 'room-1',
    senderId: 'user-1',
    senderName: '小明',
    sourceLanguage: 'zh-TW',
    targetLanguage: 'id-ID',
    detectedSourceLanguage: 'zh-TW',
    sourceText: '今天我們要確認出貨時間。',
    translatedText: 'Hari ini kita perlu memastikan waktu pengiriman.',
    latencyMs: 850,
    createdAt: '2026-05-15T12:00:00.000Z',
    ...overrides,
  };
}

describe('interpreter.text data channel schema', () => {
  it('INTERPRETER_TEXT_TOPIC 為固定字串 interpreter.text', () => {
    expect(INTERPRETER_TEXT_TOPIC).toBe(TEXT_TOPIC);
  });

  it('encode / decode 正確的 text.translation 訊息可雙向轉換', () => {
    const msg = buildValidMessage();
    const encoded = encodeInterpreterDataMessage(msg);
    expect(encoded).toBeInstanceOf(Uint8Array);
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.message).toEqual(msg);
    }
  });

  it('sourceLanguage 為 auto 也應被接受並維持原值（detectedSourceLanguage 仍須在白名單）', () => {
    const msg = buildValidMessage({
      sourceLanguage: 'auto',
      detectedSourceLanguage: 'id-ID',
      sourceText: 'Hari ini ada rapat.',
      translatedText: '今天有會議。',
      targetLanguage: 'zh-TW',
    });
    const decoded = decodeInterpreterDataMessage(encodeInterpreterDataMessage(msg));
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.message.type).toBe('text.translation');
      if (decoded.message.type === 'text.translation') {
        expect(decoded.message.sourceLanguage).toBe('auto');
        expect(decoded.message.detectedSourceLanguage).toBe('id-ID');
      }
    }
  });

  it('缺少 senderName 應回 text_translation_missing_fields', () => {
    const broken = { ...buildValidMessage() } as Record<string, unknown>;
    delete broken.senderName;
    const encoded = new TextEncoder().encode(JSON.stringify(broken));
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error).toBe('text_translation_missing_fields');
    }
  });

  it('缺少 detectedSourceLanguage 應回 text_translation_missing_fields', () => {
    const broken = { ...buildValidMessage() } as Record<string, unknown>;
    delete broken.detectedSourceLanguage;
    const encoded = new TextEncoder().encode(JSON.stringify(broken));
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error).toBe('text_translation_missing_fields');
    }
  });

  it('未知 sourceLanguage 應被擋下', () => {
    const broken = buildValidMessage({
      sourceLanguage: 'fr-FR' as unknown as 'zh-TW',
    });
    const encoded = encodeInterpreterDataMessage(broken);
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error).toBe('text_translation_bad_language');
    }
  });

  it('未知 targetLanguage 應被擋下（auto 不允許作為 target）', () => {
    const broken = buildValidMessage({
      targetLanguage: 'auto' as unknown as 'zh-TW',
    });
    const encoded = encodeInterpreterDataMessage(broken);
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error).toBe('text_translation_bad_language');
    }
  });

  it('detectedSourceLanguage 不在白名單應被擋下', () => {
    const broken = buildValidMessage({
      detectedSourceLanguage: 'auto' as unknown as 'zh-TW',
    });
    const encoded = encodeInterpreterDataMessage(broken);
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error).toBe('text_translation_bad_language');
    }
  });

  it('sourceText 過長（>500 字元）應被擋下', () => {
    const broken = buildValidMessage({
      sourceText: 'a'.repeat(501),
    });
    const encoded = encodeInterpreterDataMessage(broken);
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error).toBe('text_translation_too_long');
    }
  });

  it('translatedText 過長（>2000 字元）也擋下，避免攻擊大封包', () => {
    const broken = buildValidMessage({
      translatedText: 'a'.repeat(2001),
    });
    const encoded = encodeInterpreterDataMessage(broken);
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error).toBe('text_translation_too_long');
    }
  });

  it('未知 type 仍回 unknown_type', () => {
    const broken = { ...buildValidMessage(), type: 'text.unknown' } as Record<string, unknown>;
    const encoded = new TextEncoder().encode(JSON.stringify(broken));
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(false);
    if (!decoded.ok) {
      expect(decoded.error).toBe('unknown_type');
    }
  });

  it('既有 transcript.final 行為仍可正確 decode（schema 不退化）', () => {
    const legacy = {
      version: 1,
      type: 'transcript.final',
      id: 'legacy-1',
      roomId: 'room-1',
      speakerId: 'speaker-1',
      speakerName: 'Speaker',
      sourceLanguage: 'zh-TW',
      targetLanguage: 'id-ID',
      sourceText: 'Hello',
      translatedText: 'Halo',
      isFinal: true,
      createdAt: '2026-05-15T12:00:00.000Z',
    };
    const encoded = new TextEncoder().encode(JSON.stringify(legacy));
    const decoded = decodeInterpreterDataMessage(encoded);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.message.type).toBe('transcript.final');
    }
  });
});
