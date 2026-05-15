import fs from 'fs/promises';
import path from 'path';

import { getLabRoot } from '@/lib/server/labRoot';

export type TranscriptWireRow = {
  version?: number;
  /** 訊息來源類型：voice（語音字幕，預設）或 text（#87 打字翻譯）。 */
  type?: 'voice' | 'text';
  id?: string;
  roomId?: string;
  speakerId?: string;
  speakerName?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  /** #87：當 type=text 且 sourceLanguage='auto' 時，server 偵測到的語言。 */
  detectedSourceLanguage?: string;
  sourceText?: string;
  translatedText?: string;
  latencyMs?: number;
  createdAt?: string;
};

export type AppendTextTranslationInput = {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  sourceLanguage: 'zh-TW' | 'id-ID' | 'auto';
  targetLanguage: 'zh-TW' | 'id-ID';
  detectedSourceLanguage: 'zh-TW' | 'id-ID';
  sourceText: string;
  translatedText: string;
  latencyMs?: number;
  createdAt: string;
};

function basenameForToday(roomName: string): string {
  const slug = slugRoomName(roomName);
  const date = new Date().toISOString().slice(0, 10);
  return `${slug}-${date}.jsonl`;
}

/**
 * #87：把打字翻譯結果寫進與語音字幕同一個 JSONL（room scope，type='text'）。
 * 不更動既有 voice 寫入流程；只新增 type / detectedSourceLanguage 欄位。
 */
export async function appendTextTranslation(input: AppendTextTranslationInput): Promise<string> {
  const dir = getTranscriptsDirectory();
  await fs.mkdir(dir, { recursive: true });
  const basename = basenameForToday(input.roomId);
  const row: TranscriptWireRow = {
    version: 1,
    type: 'text',
    id: input.id,
    roomId: input.roomId,
    speakerId: input.senderId,
    speakerName: input.senderName,
    sourceLanguage: input.sourceLanguage,
    targetLanguage: input.targetLanguage,
    detectedSourceLanguage: input.detectedSourceLanguage,
    sourceText: input.sourceText,
    translatedText: input.translatedText,
    latencyMs: input.latencyMs,
    createdAt: input.createdAt,
  };
  await fs.appendFile(path.join(dir, basename), `${JSON.stringify(row)}\n`, 'utf-8');
  return basename;
}

export function getTranscriptsDirectory(): string {
  return path.join(getLabRoot(), 'data', 'transcripts');
}

export function slugRoomName(roomName: string): string {
  const s = roomName.trim().replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
  return s || 'room';
}

export async function listTranscriptBasenames(roomName: string): Promise<string[]> {
  const dir = getTranscriptsDirectory();
  const slug = slugRoomName(roomName);
  try {
    const names = await fs.readdir(dir);
    return names.filter((n) => n.startsWith(`${slug}-`) && n.endsWith('.jsonl')).sort();
  } catch {
    return [];
  }
}

function assertBasenameForRoom(roomName: string, basename: string): void {
  const slug = slugRoomName(roomName);
  if (!basename.endsWith('.jsonl')) throw new Error('bad_ext');
  if (!basename.startsWith(`${slug}-`)) throw new Error('bad_room');
  if (basename.includes('..') || basename.includes('/') || basename.includes('\\')) throw new Error('bad_path');
}

export async function readTranscriptJsonlLines(roomName: string, basename: string): Promise<TranscriptWireRow[]> {
  assertBasenameForRoom(roomName, basename);
  const p = path.join(getTranscriptsDirectory(), basename);
  const raw = await fs.readFile(p, 'utf-8');
  const lines = raw.split('\n').filter((l) => l.trim().length > 0);
  const rows: TranscriptWireRow[] = [];
  for (const line of lines) {
    try {
      rows.push(JSON.parse(line) as TranscriptWireRow);
    } catch {
      // skip bad line
    }
  }
  return rows;
}

function escapeCsvField(v: string): string {
  if (/[",\n\r]/.test(v)) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

export function transcriptsToCsv(rows: TranscriptWireRow[]): string {
  const header = [
    'createdAt',
    'type',
    'speakerId',
    'speakerName',
    'sourceLanguage',
    'targetLanguage',
    'detectedSourceLanguage',
    'sourceText',
    'translatedText',
    'latencyMs',
  ];
  const out: string[] = [header.join(',')];
  for (const r of rows) {
    out.push(
      [
        escapeCsvField(r.createdAt ?? ''),
        escapeCsvField(r.type ?? 'voice'),
        escapeCsvField(r.speakerId ?? ''),
        escapeCsvField(r.speakerName ?? ''),
        escapeCsvField(r.sourceLanguage ?? ''),
        escapeCsvField(r.targetLanguage ?? ''),
        escapeCsvField(r.detectedSourceLanguage ?? ''),
        escapeCsvField(r.sourceText ?? ''),
        escapeCsvField(r.translatedText ?? ''),
        escapeCsvField(r.latencyMs != null ? String(r.latencyMs) : ''),
      ].join(','),
    );
  }
  return out.join('\n') + '\n';
}

export function transcriptsToMarkdown(rows: TranscriptWireRow[]): string {
  const lines: string[] = [
    '# 會議口譯逐字稿',
    '',
    '| 時間 | 類型 | 發言者 | 原文 | 翻譯 | 延遲(ms) |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of rows) {
    const cells = [
      (r.createdAt ?? '').replace(/\|/g, '\\|'),
      (r.type ?? 'voice').replace(/\|/g, '\\|'),
      (r.speakerName ?? r.speakerId ?? '').replace(/\|/g, '\\|'),
      (r.sourceText ?? '').replace(/\|/g, '\\|'),
      (r.translatedText ?? '').replace(/\|/g, '\\|'),
      r.latencyMs != null ? String(r.latencyMs) : '',
    ];
    lines.push(`| ${cells.join(' | ')} |`);
  }
  lines.push('');
  return lines.join('\n');
}

export async function deleteTranscriptFile(roomName: string, basename: string): Promise<void> {
  assertBasenameForRoom(roomName, basename);
  const p = path.join(getTranscriptsDirectory(), basename);
  await fs.unlink(p);
}
