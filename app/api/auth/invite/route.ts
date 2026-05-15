import { NextResponse } from 'next/server';

import { readInvitesFile } from '@/lib/server/authStore';
import { createInviteForOwner } from '@/lib/server/authService';
import { requireOwnerUser } from '@/lib/server/requireOwner';

export async function GET(request: Request) {
  const gate = await requireOwnerUser(request);
  if (gate instanceof NextResponse) return gate;
  const f = await readInvitesFile();
  return NextResponse.json({
    invites: f.invites.map((i) => ({
      code: i.code,
      label: i.label,
      maxUses: i.maxUses,
      uses: i.uses,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
    })),
  });
}

export async function POST(request: Request) {
  const gate = await requireOwnerUser(request);
  if (gate instanceof NextResponse) return gate;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  const maxUses = typeof b.maxUses === 'number' ? b.maxUses : Number(b.maxUses) || 1;
  const ttlHours =
    b.ttlHours === null || b.ttlHours === undefined
      ? undefined
      : typeof b.ttlHours === 'number'
        ? b.ttlHours
        : Number(b.ttlHours);
  try {
    const inv = await createInviteForOwner(gate, {
      label: typeof b.label === 'string' ? b.label : undefined,
      maxUses,
      ttlHours,
    });
    return NextResponse.json({ ok: true, invite: inv });
  } catch (e) {
    const code = e instanceof Error ? e.message : 'error';
    if (code === 'invite_exists') {
      return NextResponse.json({ error: code }, { status: 409 });
    }
    return NextResponse.json({ error: code }, { status: 400 });
  }
}
