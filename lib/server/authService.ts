import { randomUUID } from 'node:crypto';

import { hashPassword, verifyPassword } from '@/lib/server/authPassword';
import {
  addInvite,
  addSession,
  addUser,
  appendPresence,
  findInvite,
  findUserBySessionToken,
  findUserByUsername,
  getOwner,
  incrementInviteUse,
  newSessionToken,
  readUsersFile,
  removeSessionByTokenHash,
  updateUser,
  hashSessionToken,
} from '@/lib/server/authStore';
import { getSessionTtlMs } from '@/lib/server/authHttp';

import type { AuthInviteRow, AuthUser, PresenceRow } from '@/lib/server/authTypes';

export function getExpectedOwnerSetupCode(): string | undefined {
  const v = process.env.MEET_OWNER_SETUP_CODE?.trim();
  return v || undefined;
}

export async function needsOwnerBootstrap(): Promise<boolean> {
  const { users } = await readUsersFile();
  return !getOwner(users);
}

export async function registerOwner(input: {
  username: string;
  password: string;
  displayName: string;
  ownerSetupCode: string;
}): Promise<AuthUser> {
  if (!(await needsOwnerBootstrap())) {
    throw new Error('owner_already_exists');
  }
  const expected = getExpectedOwnerSetupCode();
  if (!expected) {
    throw new Error('owner_setup_not_configured');
  }
  if (input.ownerSetupCode.trim() !== expected) {
    throw new Error('invalid_owner_setup_code');
  }
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new Error('invalid_username');
  }
  const displayName = input.displayName.trim();
  if (displayName.length < 1 || displayName.length > 40) {
    throw new Error('invalid_display_name');
  }
  if (input.password.length < 8) {
    throw new Error('weak_password');
  }
  const { salt, hash } = await hashPassword(input.password);
  const user: AuthUser = {
    id: randomUUID(),
    username,
    displayName,
    passwordHash: hash,
    salt,
    role: 'owner',
    createdAt: new Date().toISOString(),
  };
  await addUser(user);
  return user;
}

export async function registerMember(input: {
  username: string;
  password: string;
  displayName: string;
  inviteCode: string;
}): Promise<AuthUser> {
  if (await needsOwnerBootstrap()) {
    throw new Error('owner_required_first');
  }
  const inv = await findInvite(input.inviteCode);
  if (!inv) {
    throw new Error('invalid_invite');
  }
  const now = Date.now();
  if (inv.expiresAt != null && inv.expiresAt < now) {
    throw new Error('invite_expired');
  }
  if (inv.uses >= inv.maxUses) {
    throw new Error('invite_exhausted');
  }
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new Error('invalid_username');
  }
  const displayName = input.displayName.trim();
  if (displayName.length < 1 || displayName.length > 40) {
    throw new Error('invalid_display_name');
  }
  if (input.password.length < 8) {
    throw new Error('weak_password');
  }
  const { salt, hash } = await hashPassword(input.password);
  const user: AuthUser = {
    id: randomUUID(),
    username,
    displayName,
    passwordHash: hash,
    salt,
    role: 'member',
    createdAt: new Date().toISOString(),
  };
  await addUser(user);
  await incrementInviteUse(inv.code);
  return user;
}

export async function login(input: { username: string; password: string }): Promise<AuthUser> {
  const { users } = await readUsersFile();
  const u = findUserByUsername(users, input.username);
  if (!u) {
    throw new Error('invalid_credentials');
  }
  const ok = await verifyPassword(input.password, u.salt, u.passwordHash);
  if (!ok) {
    throw new Error('invalid_credentials');
  }
  await updateUser(u.id, { lastLoginAt: new Date().toISOString() });
  return u;
}

export async function createSessionRecord(userId: string): Promise<{ token: string; expiresAt: number }> {
  const token = newSessionToken();
  const expiresAt = Date.now() + getSessionTtlMs();
  await addSession({
    tokenHash: hashSessionToken(token),
    userId,
    expiresAt,
    createdAt: new Date().toISOString(),
  });
  return { token, expiresAt };
}

export async function logoutByToken(token: string | null): Promise<void> {
  if (!token) return;
  await removeSessionByTokenHash(hashSessionToken(token));
}

export async function resolveUserFromToken(token: string | null): Promise<AuthUser | null> {
  if (!token) return null;
  return findUserBySessionToken(token);
}

export async function createInviteForOwner(owner: AuthUser, input: { label?: string; maxUses: number; ttlHours?: number | null }): Promise<AuthInviteRow> {
  if (owner.role !== 'owner') {
    throw new Error('forbidden');
  }
  const raw = newSessionToken().slice(0, 12);
  const code = `inv-${raw}`;
  const ttl = input.ttlHours;
  const expiresAt =
    ttl == null || ttl <= 0 ? null : Date.now() + ttl * 60 * 60 * 1000;
  const inv: AuthInviteRow = {
    code,
    createdBy: owner.id,
    label: input.label?.trim() || undefined,
    maxUses: Math.min(1000, Math.max(1, input.maxUses)),
    uses: 0,
    expiresAt,
    createdAt: new Date().toISOString(),
  };
  await addInvite(inv);
  return inv;
}

export async function recordPresence(row: PresenceRow): Promise<void> {
  await appendPresence(row);
}
