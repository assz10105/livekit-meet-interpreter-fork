import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GET as agentGet, POST as agentPost } from '@/app/api/interpreter/agent/route';
import { maskSecrets } from '@/lib/server/interpreterAgentControl';
import {
  createInviteForOwner,
  createSessionRecord,
  registerMember,
  registerOwner,
} from '@/lib/server/authService';

describe('/api/interpreter/agent (owner gate, action enum, masking)', () => {
  let tmpLab: string;
  let ownerToken: string;
  let viewerToken: string;
  const prevEnv: Record<string, string | undefined> = {};

  function setEnv(key: string, value: string) {
    if (!(key in prevEnv)) prevEnv[key] = process.env[key];
    process.env[key] = value;
  }

  beforeAll(async () => {
    tmpLab = mkdtempSync(path.join(tmpdir(), 'meet-agent-test-'));
    setEnv('LIVEKIT_INTERPRETER_LAB_ROOT', tmpLab);
    setEnv('MEET_OWNER_SETUP_CODE', 'setup-secret-2');
    mkdirSync(path.join(tmpLab, 'data', 'auth'), { recursive: true });

    const owner = await registerOwner({
      username: 'agent_owner',
      password: 'password123',
      displayName: '房主',
      ownerSetupCode: 'setup-secret-2',
    });
    ownerToken = (await createSessionRecord(owner.id)).token;
    const invite = await createInviteForOwner(owner, { maxUses: 1 });
    const viewer = await registerMember({
      username: 'agent_viewer',
      password: 'password123',
      displayName: '一般人',
      inviteCode: invite.code,
    });
    viewerToken = (await createSessionRecord(viewer.id)).token;
  });

  afterAll(() => {
    rmSync(tmpLab, { recursive: true, force: true });
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('GET 沒有 cookie 應回 401', async () => {
    const req = new NextRequest('http://localhost/api/interpreter/agent');
    const res = await agentGet(req);
    expect(res.status).toBe(401);
  });

  it('GET 一般使用者應回 403', async () => {
    const req = new NextRequest('http://localhost/api/interpreter/agent', {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(viewerToken)}` },
    });
    const res = await agentGet(req);
    expect(res.status).toBe(403);
  });

  it('POST 房主給未知 action 應回 400 並列出 allowlist', async () => {
    const req = new NextRequest('http://localhost/api/interpreter/agent', {
      method: 'POST',
      headers: {
        cookie: `lk_meet_session=${encodeURIComponent(ownerToken)}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ action: 'rm-rf' }),
    });
    const res = await agentPost(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; allowed: string[] };
    expect(body.error).toBe('invalid_action');
    expect(body.allowed).toEqual(expect.arrayContaining(['start', 'stop', 'restart', 'status']));
  });

  it('POST 房主帶 invalid_json 應回 400', async () => {
    const req = new NextRequest('http://localhost/api/interpreter/agent', {
      method: 'POST',
      headers: {
        cookie: `lk_meet_session=${encodeURIComponent(ownerToken)}`,
        'content-type': 'application/json',
      },
      body: '{not-json',
    });
    const res = await agentPost(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('invalid_json');
  });

  it('GET 房主於空 lab root 應回 unsupported runtime', async () => {
    const req = new NextRequest('http://localhost/api/interpreter/agent', {
      headers: { cookie: `lk_meet_session=${encodeURIComponent(ownerToken)}` },
    });
    const res = await agentGet(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      runtime: { kind: string };
      ok: boolean;
      running: boolean;
    };
    expect(body.runtime.kind).toBe('unsupported');
    expect(body.ok).toBe(false);
    expect(body.running).toBe(false);
  });

  it('maskSecrets 會遮罩 sk-xxx / LIVEKIT_API_SECRET / BWS token / OPENAI key', () => {
    const masked = maskSecrets(
      [
        'OPENAI_API_KEY=sk-abc123def456ghi789',
        'LIVEKIT_API_SECRET=secretsecretsecret123',
        'LIVEKIT_API_KEY=APIxxxxxx',
        'BWS_ACCESS_TOKEN=bws_xxxxxxxxxxxxxxxx',
        'connecting devsecretXYZ to livekit',
        'token sk-VeryLongSecret_2026',
      ].join('\n'),
    );
    expect(masked).not.toContain('sk-abc123def456ghi789');
    expect(masked).not.toContain('secretsecretsecret123');
    expect(masked).not.toContain('APIxxxxxx');
    expect(masked).not.toContain('bws_xxxxxxxxxxxxxxxx');
    expect(masked).not.toContain('devsecretXYZ');
    expect(masked).not.toContain('VeryLongSecret_2026');
    expect(masked).toContain('sk-***');
    expect(masked).toContain('LIVEKIT_API_SECRET=***');
    expect(masked).toContain('BWS_ACCESS_TOKEN=***');
  });

  it('maskSecrets 會把獨立出現的 bws_ token 遮成 bws_***', () => {
    const masked = maskSecrets('using token bws_standalonelongtoken123 for project sync');
    expect(masked).not.toContain('bws_standalonelongtoken123');
    expect(masked).toContain('bws_***');
  });

  it('maskSecrets 涵蓋 MEET_OWNER_SETUP_CODE / JWT_SECRET / S3 / TURN', () => {
    const masked = maskSecrets(
      [
        'MEET_OWNER_SETUP_CODE=ownersetupabc123',
        'JWT_SECRET=jwtSuperSecret999',
        'SESSION_SECRET=sess_top_secret',
        'AWS_SECRET_ACCESS_KEY=awsHiddenSecret==',
        'S3_KEY_SECRET=s3hidden',
        'TURN_SECRET=turnLockedDown',
      ].join('\n'),
    );
    expect(masked).not.toContain('ownersetupabc123');
    expect(masked).not.toContain('jwtSuperSecret999');
    expect(masked).not.toContain('sess_top_secret');
    expect(masked).not.toContain('awsHiddenSecret==');
    expect(masked).not.toContain('s3hidden');
    expect(masked).not.toContain('turnLockedDown');
    expect(masked).toContain('MEET_OWNER_SETUP_CODE=***');
    expect(masked).toContain('JWT_SECRET=***');
  });

  it('maskSecrets 會把 process.env 內的真實 MEET_OWNER_SETUP_CODE 值換掉（即使 log 沒帶名稱）', () => {
    const text = `agent connecting with code ${process.env.MEET_OWNER_SETUP_CODE} ok`;
    const masked = maskSecrets(text);
    expect(process.env.MEET_OWNER_SETUP_CODE).toBe('setup-secret-2');
    expect(masked).not.toContain('setup-secret-2');
    expect(masked).toContain('***');
  });
});
