import { randomString } from '@/lib/client-utils';
import { isSecureRequest } from '@/lib/server/authHttp';
import { getDefaultRoomName } from '@/lib/server/defaultRoom';
import { getLiveKitURL } from '@/lib/getLiveKitURL';
import { normalizeListenLanguage, PARTICIPANT_LISTEN_LANGUAGE_METADATA_KEY } from '@/lib/interpreter/listenLanguage';
import { getAuthUser } from '@/lib/server/requireOwner';
import { ConnectionDetails } from '@/lib/types';
import { AccessToken, AccessTokenOptions, VideoGrant } from 'livekit-server-sdk';
import { NextRequest, NextResponse } from 'next/server';

const COOKIE_KEY = 'random-participant-postfix';

export async function GET(request: NextRequest) {
  try {
    const livekitUrl = process.env.LIVEKIT_URL;
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    const user = await getAuthUser(request);
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const roomName = request.nextUrl.searchParams.get('roomName');
    const region = request.nextUrl.searchParams.get('region');
    const listenLanguage = normalizeListenLanguage(request.nextUrl.searchParams.get('listenLanguage'));
    const rawDisplayNameParam = request.nextUrl.searchParams.get('displayName');
    if (!livekitUrl) {
      throw new Error('LIVEKIT_URL is not defined');
    }
    const livekitServerUrl = region ? getLiveKitURL(livekitUrl, region) : livekitUrl;
    let randomParticipantPostfix = request.cookies.get(COOKIE_KEY)?.value;
    if (livekitServerUrl === undefined) {
      throw new Error('Invalid region');
    }

    if (typeof roomName !== 'string') {
      return NextResponse.json({ error: 'missing_room' }, { status: 400 });
    }
    const allowed = getDefaultRoomName();
    if (roomName.trim() !== allowed) {
      return NextResponse.json({ error: 'room_locked', defaultRoomName: allowed }, { status: 403 });
    }

    if (!randomParticipantPostfix) {
      randomParticipantPostfix = randomString(4);
    }

    // 此次會議顯示名稱：優先使用 query 帶入（trim），未帶或空字串時 fallback 為登入 displayName。
    // 超過 40 字直接擋下，避免 token / metadata / 房內顯示被惡意撐爆。
    const fallbackDisplayName = user.displayName.trim();
    let displayName = fallbackDisplayName;
    if (rawDisplayNameParam !== null) {
      const trimmed = rawDisplayNameParam.trim();
      if (trimmed.length > 40) {
        return NextResponse.json({ error: 'invalid_display_name' }, { status: 400 });
      }
      displayName = trimmed.length === 0 ? fallbackDisplayName : trimmed;
    }
    const metadata = JSON.stringify({
      userId: user.id,
      role: user.role,
      displayName,
      username: user.username,
      [PARTICIPANT_LISTEN_LANGUAGE_METADATA_KEY]: listenLanguage,
    });

    const participantToken = await createParticipantToken(
      {
        identity: `${user.username}_${randomParticipantPostfix}`,
        name: displayName,
        metadata,
      },
      roomName.trim(),
      apiKey,
      apiSecret,
    );

    const data: ConnectionDetails = {
      serverUrl: livekitServerUrl,
      roomName: roomName.trim(),
      participantToken,
      participantName: displayName,
    };
    const secure = isSecureRequest(request);
    const cookieParts = [
      `${COOKIE_KEY}=${randomParticipantPostfix}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Expires=${getCookieExpirationTime()}`,
    ];
    if (secure) cookieParts.push('Secure');
    return new NextResponse(JSON.stringify(data), {
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': cookieParts.join('; '),
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      return new NextResponse(error.message, { status: 500 });
    }
  }
}

function createParticipantToken(
  userInfo: AccessTokenOptions,
  roomName: string,
  apiKey: string | undefined,
  apiSecret: string | undefined,
) {
  const at = new AccessToken(apiKey, apiSecret, userInfo);
  at.ttl = '5m';
  const grant: VideoGrant = {
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true,
    canUpdateOwnMetadata: true,
  };
  at.addGrant(grant);
  return at.toJwt();
}

function getCookieExpirationTime(): string {
  const now = new Date();
  const time = now.getTime();
  const expireTime = time + 60 * 120 * 1000;
  now.setTime(expireTime);
  return now.toUTCString();
}
