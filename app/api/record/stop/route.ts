import { EgressClient } from 'livekit-server-sdk';
import { NextRequest, NextResponse } from 'next/server';

import { assertRoomMatchesDefault } from '@/lib/server/assertDefaultRoom';
import { requireOwnerUser } from '@/lib/server/requireOwner';

export async function GET(req: NextRequest) {
  try {
    const ownerGate = await requireOwnerUser(req);
    if (ownerGate instanceof NextResponse) return ownerGate;

    const roomName = req.nextUrl.searchParams.get('roomName');

    /**
     * 已加上房主 session 與固定房名校驗。
     */

    if (roomName === null) {
      return new NextResponse('Missing roomName parameter', { status: 403 });
    }
    const roomErr = assertRoomMatchesDefault(roomName);
    if (roomErr) return roomErr;

    const { LIVEKIT_API_KEY, LIVEKIT_API_SECRET, LIVEKIT_URL } = process.env;

    const hostURL = new URL(LIVEKIT_URL!);
    hostURL.protocol = 'https:';

    const egressClient = new EgressClient(hostURL.origin, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
    const activeEgresses = (await egressClient.listEgress({ roomName })).filter(
      (info) => info.status < 2,
    );
    if (activeEgresses.length === 0) {
      return new NextResponse('No active recording found', { status: 404 });
    }
    await Promise.all(activeEgresses.map((info) => egressClient.stopEgress(info.egressId)));

    return new NextResponse(null, { status: 200 });
  } catch (error) {
    if (error instanceof Error) {
      return new NextResponse(error.message, { status: 500 });
    }
  }
}
