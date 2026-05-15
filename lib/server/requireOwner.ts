import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { readSessionTokenFromRequest } from '@/lib/server/authHttp';
import { resolveUserFromToken } from '@/lib/server/authService';

import type { AuthUser } from '@/lib/server/authTypes';

export async function getAuthUser(request: NextRequest | Request): Promise<AuthUser | null> {
  const token = readSessionTokenFromRequest(request as Request);
  return resolveUserFromToken(token);
}

export async function requireAuthUser(request: NextRequest | Request): Promise<AuthUser | NextResponse> {
  const u = await getAuthUser(request);
  if (!u) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return u;
}

export async function requireOwnerUser(request: NextRequest | Request): Promise<AuthUser | NextResponse> {
  const gate = await requireAuthUser(request);
  if (gate instanceof NextResponse) return gate;
  if (gate.role !== 'owner') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  return gate;
}
