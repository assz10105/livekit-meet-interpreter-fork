import { NextResponse } from 'next/server';

import { devResetUsage } from '@/lib/server/interpreterUsageStore';
import { requireOwnerUser } from '@/lib/server/requireOwner';

export async function POST(request: Request) {
  const ownerGate = await requireOwnerUser(request);
  if (ownerGate instanceof NextResponse) return ownerGate;

  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  await devResetUsage();
  return NextResponse.json({ ok: true });
}
