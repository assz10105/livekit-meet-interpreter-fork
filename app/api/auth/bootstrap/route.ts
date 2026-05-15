import { NextResponse } from 'next/server';

import { needsOwnerBootstrap } from '@/lib/server/authService';

export async function GET() {
  return NextResponse.json({ needsOwnerSetup: await needsOwnerBootstrap() });
}
