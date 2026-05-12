import { NextResponse } from 'next/server';

import { computeUsagePublic } from '@/lib/server/interpreterUsageStore';

export async function GET() {
  const body = await computeUsagePublic();
  return NextResponse.json(body);
}
