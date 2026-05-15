import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GET as connectionDetailsGet } from '@/app/api/connection-details/route';
import { GET as meGet } from '@/app/api/auth/me/route';
import { GET as settingsPublicGet } from '@/app/api/interpreter/settings/public/route';
import { createSessionRecord, registerOwner } from '@/lib/server/authService';
import { DEFAULT_LISTEN_LANGUAGE } from '@/lib/interpreter/listenLanguage';

function decodeJwtPayload(token: string): Record<string, unknown> {
  const part = token.split('.')[1];
  if (!part) throw new Error('missing JWT payload');
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

/**
 * `connectionDetailsGet` 在 catch 分支裡只在 `error instanceof Error` 才回 NextResponse，
 * 因此 TS 推得回傳型別是 `NextResponse | undefined`。整合測試只關心 happy path，
 * 用此 helper 把 `undefined` 直接斷言成錯誤，避免每個案例都要先 if 守衛。
 */
function unwrapResponse<T>(value: T | undefined, label = 'route handler'): T {
  if (!value) throw new Error(`${label} returned undefined`);
  return value;
}

describe('auth + connection-details API integration', () => {
  let tmpLab: string;
  let sessionToken: string;
  const prevEnv: Record<string, string | undefined> = {};

  function setEnv(key: string, value: string) {
    if (!(key in prevEnv)) prevEnv[key] = process.env[key];
    process.env[key] = value;
  }

  beforeAll(async () => {
    tmpLab = mkdtempSync(path.join(tmpdir(), 'meet-auth-test-'));
    setEnv('LIVEKIT_INTERPRETER_LAB_ROOT', tmpLab);
    setEnv('LIVEKIT_URL', 'wss://test.example.com');
    setEnv('LIVEKIT_API_KEY', 'APIdevkeydevkey');
    setEnv('LIVEKIT_API_SECRET', 'secretsecretsecretsecretsecretsecret12');
    setEnv('TARGET_ROOM', 'int-room-1');
    setEnv('MEET_OWNER_SETUP_CODE', 'setup-secret-1');
    mkdirSync(path.join(tmpLab, 'data', 'auth'), { recursive: true });

    const user = await registerOwner({
      username: 'owner_z',
      password: 'password123',
      displayName: '房主測試',
      ownerSetupCode: 'setup-secret-1',
    });
    const sess = await createSessionRecord(user.id);
    sessionToken = sess.token;
  });

  afterAll(() => {
    rmSync(tmpLab, { recursive: true, force: true });
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('GET /api/connection-details returns 401 without session cookie', async () => {
    const req = new NextRequest('http://localhost/api/connection-details?roomName=int-room-1');
    const res = unwrapResponse(await connectionDetailsGet(req), 'connection-details');
    expect(res.status).toBe(401);
  });

  it('GET /api/interpreter/settings/public returns 401 without cookie', async () => {
    const req = new NextRequest('http://localhost/api/interpreter/settings/public');
    const res = await settingsPublicGet(req);
    expect(res.status).toBe(401);
  });

  it('GET /api/auth/me returns user when cookie is valid', async () => {
    const req = new NextRequest('http://localhost/api/auth/me', {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(sessionToken)}` },
    });
    const res = await meGet(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { username: string; displayName: string } };
    expect(body.user.username).toBe('owner_z');
    expect(body.user.displayName).toBe('房主測試');
  });

  it('GET /api/connection-details returns 403 when room does not match default', async () => {
    const req = new NextRequest('http://localhost/api/connection-details?roomName=wrong-room', {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(sessionToken)}` },
    });
    const res = unwrapResponse(await connectionDetailsGet(req), 'connection-details');
    expect(res.status).toBe(403);
  });

  it('GET /api/connection-details returns 200 and JWT with valid session and room', async () => {
    const req = new NextRequest('http://localhost/api/connection-details?roomName=int-room-1&listenLanguage=vi-VN', {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(sessionToken)}` },
    });
    const res = unwrapResponse(await connectionDetailsGet(req), 'connection-details');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      participantToken: string;
      participantName: string;
      roomName: string;
    };
    expect(body.roomName).toBe('int-room-1');
    expect(body.participantName).toBe('房主測試');
    expect(body.participantToken.length).toBeGreaterThan(30);
    const payload = decodeJwtPayload(body.participantToken);
    const metadata = JSON.parse(String(payload.metadata ?? '{}')) as Record<string, unknown>;
    expect(metadata.interpreterListenLanguage).toBe('vi-VN');
    expect((payload.video as Record<string, unknown>).canUpdateOwnMetadata).toBe(true);
  });

  it('GET /api/connection-details falls back to default listen language for unknown query value', async () => {
    const req = new NextRequest('http://localhost/api/connection-details?roomName=int-room-1&listenLanguage=ja-JP', {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(sessionToken)}` },
    });
    const res = unwrapResponse(await connectionDetailsGet(req), 'connection-details');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { participantToken: string };
    const payload = decodeJwtPayload(body.participantToken);
    const metadata = JSON.parse(String(payload.metadata ?? '{}')) as Record<string, unknown>;
    expect(metadata.interpreterListenLanguage).toBe(DEFAULT_LISTEN_LANGUAGE);
  });

  it('GET /api/connection-details uses displayName query param when provided', async () => {
    const url =
      'http://localhost/api/connection-details?roomName=int-room-1&displayName=' +
      encodeURIComponent('A123 - 客戶');
    const req = new NextRequest(url, {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(sessionToken)}` },
    });
    const res = unwrapResponse(await connectionDetailsGet(req), 'connection-details');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      participantToken: string;
      participantName: string;
    };
    expect(body.participantName).toBe('A123 - 客戶');
    const payload = decodeJwtPayload(body.participantToken);
    expect(payload.name).toBe('A123 - 客戶');
    const metadata = JSON.parse(String(payload.metadata ?? '{}')) as Record<string, unknown>;
    expect(metadata.displayName).toBe('A123 - 客戶');
  });

  it('GET /api/connection-details falls back to login displayName when displayName param is empty', async () => {
    const req = new NextRequest('http://localhost/api/connection-details?roomName=int-room-1&displayName=', {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(sessionToken)}` },
    });
    const res = unwrapResponse(await connectionDetailsGet(req), 'connection-details');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      participantToken: string;
      participantName: string;
    };
    expect(body.participantName).toBe('房主測試');
    const payload = decodeJwtPayload(body.participantToken);
    expect(payload.name).toBe('房主測試');
    const metadata = JSON.parse(String(payload.metadata ?? '{}')) as Record<string, unknown>;
    expect(metadata.displayName).toBe('房主測試');
  });

  it('GET /api/connection-details returns 400 when displayName exceeds 40 characters', async () => {
    const tooLong = '名'.repeat(41);
    const url =
      'http://localhost/api/connection-details?roomName=int-room-1&displayName=' +
      encodeURIComponent(tooLong);
    const req = new NextRequest(url, {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(sessionToken)}` },
    });
    const res = unwrapResponse(await connectionDetailsGet(req), 'connection-details');
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe('invalid_display_name');
  });
});
