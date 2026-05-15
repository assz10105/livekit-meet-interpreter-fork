import { createHash, randomBytes } from 'node:crypto';
import fs from 'fs/promises';
import path from 'path';

import { getLabRoot } from '@/lib/server/labRoot';

import type {
  AuthInvitesFile,
  AuthInviteRow,
  AuthSessionsFile,
  AuthSessionRow,
  AuthUser,
  AuthUsersFile,
  PresenceRow,
} from '@/lib/server/authTypes';

export function getAuthDirectory(): string {
  return path.join(getLabRoot(), 'data', 'auth');
}

function usersPath() {
  return path.join(getAuthDirectory(), 'users.json');
}
function sessionsPath() {
  return path.join(getAuthDirectory(), 'sessions.json');
}
function invitesPath() {
  return path.join(getAuthDirectory(), 'invite-codes.json');
}
function presencePath() {
  return path.join(getAuthDirectory(), 'presence.jsonl');
}

async function ensureAuthDir() {
  await fs.mkdir(getAuthDirectory(), { recursive: true });
}

export async function readUsersFile(): Promise<AuthUsersFile> {
  try {
    const raw = await fs.readFile(usersPath(), 'utf-8');
    const parsed = JSON.parse(raw) as AuthUsersFile;
    return { users: Array.isArray(parsed.users) ? parsed.users : [] };
  } catch {
    return { users: [] };
  }
}

export async function writeUsersFile(next: AuthUsersFile): Promise<void> {
  await ensureAuthDir();
  await fs.writeFile(usersPath(), JSON.stringify(next, null, 2), 'utf-8');
}

export async function readSessionsFile(): Promise<AuthSessionsFile> {
  try {
    const raw = await fs.readFile(sessionsPath(), 'utf-8');
    const parsed = JSON.parse(raw) as AuthSessionsFile;
    return { sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [] };
  } catch {
    return { sessions: [] };
  }
}

export async function writeSessionsFile(next: AuthSessionsFile): Promise<void> {
  await ensureAuthDir();
  await fs.writeFile(sessionsPath(), JSON.stringify(next, null, 2), 'utf-8');
}

export async function readInvitesFile(): Promise<AuthInvitesFile> {
  try {
    const raw = await fs.readFile(invitesPath(), 'utf-8');
    const parsed = JSON.parse(raw) as AuthInvitesFile;
    return { invites: Array.isArray(parsed.invites) ? parsed.invites : [] };
  } catch {
    return { invites: [] };
  }
}

export async function writeInvitesFile(next: AuthInvitesFile): Promise<void> {
  await ensureAuthDir();
  await fs.writeFile(invitesPath(), JSON.stringify(next, null, 2), 'utf-8');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function newSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export async function appendPresence(row: PresenceRow): Promise<void> {
  await ensureAuthDir();
  const line = `${JSON.stringify(row)}\n`;
  await fs.appendFile(presencePath(), line, 'utf-8');
}

export async function readRecentPresence(maxLines: number): Promise<PresenceRow[]> {
  try {
    const fh = await fs.open(presencePath(), 'r');
    try {
      const stat = await fh.stat();
      if (stat.size === 0) return [];
      const tailBytes = Math.min(stat.size, 256 * 1024);
      const buf = Buffer.alloc(tailBytes);
      const { bytesRead } = await fh.read(buf, 0, tailBytes, stat.size - tailBytes);
      const text = buf.subarray(0, bytesRead).toString('utf-8');
      const lines = text.split('\n').filter((l) => l.trim().length > 0);
      const slice = lines.slice(-maxLines);
      const out: PresenceRow[] = [];
      for (const line of slice) {
        try {
          out.push(JSON.parse(line) as PresenceRow);
        } catch {
          /* skip */
        }
      }
      return out;
    } finally {
      await fh.close();
    }
  } catch (e: unknown) {
    const code = (e as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') return [];
    throw e;
  }
}

export function findUserByUsername(users: AuthUser[], username: string): AuthUser | undefined {
  const key = username.trim().toLowerCase();
  return users.find((u) => u.username.toLowerCase() === key);
}

export function getOwner(users: AuthUser[]): AuthUser | undefined {
  return users.find((u) => u.role === 'owner');
}

export async function addUser(user: AuthUser): Promise<void> {
  const f = await readUsersFile();
  if (findUserByUsername(f.users, user.username)) {
    throw new Error('username_taken');
  }
  f.users.push(user);
  await writeUsersFile(f);
}

export async function updateUser(userId: string, patch: Partial<Pick<AuthUser, 'lastLoginAt'>>): Promise<void> {
  const f = await readUsersFile();
  const idx = f.users.findIndex((u) => u.id === userId);
  if (idx < 0) throw new Error('user_not_found');
  f.users[idx] = { ...f.users[idx], ...patch };
  await writeUsersFile(f);
}

export async function addSession(row: AuthSessionRow): Promise<void> {
  const f = await readSessionsFile();
  const now = Date.now();
  f.sessions = f.sessions.filter((s) => s.expiresAt > now);
  f.sessions.push(row);
  await writeSessionsFile(f);
}

export async function removeSessionByTokenHash(tokenHash: string): Promise<void> {
  const f = await readSessionsFile();
  f.sessions = f.sessions.filter((s) => s.tokenHash !== tokenHash);
  await writeSessionsFile(f);
}

export async function findUserBySessionToken(token: string): Promise<AuthUser | null> {
  const h = hashSessionToken(token);
  const f = await readSessionsFile();
  const now = Date.now();
  const row = f.sessions.find((s) => s.tokenHash === h && s.expiresAt > now);
  if (!row) return null;
  const users = await readUsersFile();
  return users.users.find((u) => u.id === row.userId) ?? null;
}

export async function findInvite(code: string): Promise<AuthInviteRow | undefined> {
  const f = await readInvitesFile();
  const key = code.trim().toLowerCase();
  return f.invites.find((i) => i.code.toLowerCase() === key);
}

export async function incrementInviteUse(code: string): Promise<void> {
  const f = await readInvitesFile();
  const key = code.trim().toLowerCase();
  const inv = f.invites.find((i) => i.code.toLowerCase() === key);
  if (!inv) return;
  inv.uses += 1;
  await writeInvitesFile(f);
}

export async function addInvite(inv: AuthInviteRow): Promise<void> {
  const f = await readInvitesFile();
  if (f.invites.some((i) => i.code.toLowerCase() === inv.code.toLowerCase())) {
    throw new Error('invite_exists');
  }
  f.invites.push(inv);
  await writeInvitesFile(f);
}
