import fs from 'fs/promises';
import path from 'path';

import { getLabRoot } from '@/lib/server/labRoot';

export type TranscriptWireRow = {
  version?: number;
  type?: string;
  id?: string;
  roomId?: string;
  speakerId?: string;
  speakerName?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  sourceText?: string;
  translatedText?: string;
  latencyMs?: number;
  createdAt?: string;
};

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
    'speakerId',
    'speakerName',
    'sourceLanguage',
    'targetLanguage',
    'sourceText',
    'translatedText',
    'latencyMs',
  ];
  const out: string[] = [header.join(',')];
  for (const r of rows) {
    out.push(
      [
        escapeCsvField(r.createdAt ?? ''),
        escapeCsvField(r.speakerId ?? ''),
        escapeCsvField(r.speakerName ?? ''),
        escapeCsvField(r.sourceLanguage ?? ''),
        escapeCsvField(r.targetLanguage ?? ''),
        escapeCsvField(r.sourceText ?? ''),
        escapeCsvField(r.translatedText ?? ''),
        escapeCsvField(r.latencyMs != null ? String(r.latencyMs) : ''),
      ].join(','),
    );
  }
  return out.join('\n') + '\n';
}

export function transcriptsToMarkdown(rows: TranscriptWireRow[]): string {
  const lines: string[] = ['# 會議口譯逐字稿', '', '| 時間 | 發言者 | 原文 | 翻譯 | 延遲(ms) |', '| --- | --- | --- | --- | --- |'];
  for (const r of rows) {
    const cells = [
      (r.createdAt ?? '').replace(/\|/g, '\\|'),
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
