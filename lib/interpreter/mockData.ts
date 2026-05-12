import type { TranscriptEntry } from '@/lib/interpreter/types';

/** 階段 9B：僅供本機 UI 預覽的假資料，不寫入伺服器、不走 data channel。 */
export function createMockInterpreterTranscripts(roomId: string): TranscriptEntry[] {
  const now = Date.now();
  return [
    {
      id: 'mock-entry-1',
      roomId,
      speakerId: 'mock-tw-user',
      speakerName: '台灣使用者',
      sourceLanguage: 'zh-TW',
      targetLanguage: 'id-ID',
      sourceText: '今天我們要確認出貨時間。',
      translatedText: 'Hari ini kita perlu memastikan waktu pengiriman.',
      isFinal: true,
      latencyMs: 1200,
      createdAt: now - 120_000,
    },
    {
      id: 'mock-entry-2',
      roomId,
      speakerId: 'mock-id-user',
      speakerName: '印尼使用者',
      sourceLanguage: 'id-ID',
      targetLanguage: 'zh-TW',
      sourceText: 'Besok pagi barang akan siap.',
      translatedText: '明天早上貨物會準備好。',
      isFinal: true,
      latencyMs: 1400,
      createdAt: now - 60_000,
    },
  ];
}
