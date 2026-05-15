import { NextResponse } from 'next/server';

import { getAgentTargetRoomHint, getDefaultRoomName } from '@/lib/server/defaultRoom';

export async function GET() {
  return NextResponse.json({
    defaultRoomName: getDefaultRoomName(),
    agentTargetRoom: getAgentTargetRoomHint(),
  });
}
