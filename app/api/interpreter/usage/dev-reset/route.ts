import { NextResponse } from 'next/server';

import { devResetUsage } from '@/lib/server/interpreterUsageStore';

export async function POST() {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  await devResetUsage();
  return NextResponse.json({ ok: true });
}
