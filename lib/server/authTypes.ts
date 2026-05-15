export type AuthRole = 'owner' | 'member';

export type AuthUser = {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  salt: string;
  role: AuthRole;
  createdAt: string;
  lastLoginAt?: string;
};

export type AuthUsersFile = {
  users: AuthUser[];
};

export type AuthSessionRow = {
  tokenHash: string;
  userId: string;
  expiresAt: number;
  createdAt: string;
};

export type AuthSessionsFile = {
  sessions: AuthSessionRow[];
};

export type AuthInviteRow = {
  code: string;
  createdBy: string;
  label?: string;
  maxUses: number;
  uses: number;
  expiresAt: number | null;
  createdAt: string;
};

export type AuthInvitesFile = {
  invites: AuthInviteRow[];
};

export type PresenceEventType = 'login' | 'join_room' | 'leave_room' | 'logout';

export type PresenceRow = {
  ts: string;
  type: PresenceEventType;
  userId: string;
  username: string;
  displayName: string;
  role: AuthRole;
  roomName?: string;
};
