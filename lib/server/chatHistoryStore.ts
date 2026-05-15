import fs from 'fs/promises';
import path from 'path';

import type { ChatHistoryRow } from '@/lib/chatHistoryTypes';
import { getLabRoot } from '@/lib/server/labRoot';

export type { ChatHistoryRow };

export function getChatHistoryDirectory(): string {
  return path.join(getLabRoot(), 'data', 'chat-history');
}

export function slugRoomNameForChat(roomName: string): string {
  const s = roomName.trim().replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
  return s || 'room';
}

function filePathForRoom(roomName: string): string {
  const slug = slugRoomNameForChat(roomName);
  if (slug.includes('..') || slug.includes('/') || slug.includes('\\')) {
    throw new Error('bad_room');
  }
  return path.join(getChatHistoryDirectory(), `${slug}.jsonl`);
}

export async function appendChatHistoryLine(roomName: string, row: ChatHistoryRow): Promise<void> {
  const dir = getChatHistoryDirectory();
  await fs.mkdir(dir, { recursive: true });
  const p = filePathForRoom(roomName);
  const line = `${JSON.stringify(row)}\n`;
  await fs.appendFile(p, line, 'utf-8');
}

/** 讀取最後 maxLines 筆（從檔尾讀一段，避免整檔讀入過大）。 */
export async function readRecentChatHistory(
  roomName: string,
  maxLines: number,
): Promise<ChatHistoryRow[]> {
  const p = filePathForRoom(roomName);
  try {
    const fh = await fs.open(p, 'r');
    try {
      const stat = await fh.stat();
      if (stat.size === 0) return [];
      const tailBytes = Math.min(stat.size, 512 * 1024);
      const buf = Buffer.alloc(tailBytes);
      const { bytesRead } = await fh.read(buf, 0, tailBytes, stat.size - tailBytes);
      const text = buf.subarray(0, bytesRead).toString('utf-8');
      const lines = text.split('\n').filter((l) => l.trim().length > 0);
      const slice = lines.slice(-maxLines);
      const rows: ChatHistoryRow[] = [];
      for (const line of slice) {
        try {
          rows.push(JSON.parse(line) as ChatHistoryRow);
        } catch {
          /* skip */
        }
      }
      return rows;
    } finally {
      await fh.close();
    }
  } catch (e: unknown) {
    const code = (e as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') return [];
    throw e;
  }
}
