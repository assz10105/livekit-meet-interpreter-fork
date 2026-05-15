import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { POST as textTranslatePost } from '@/app/api/interpreter/text-translate/route';
import {
  createInviteForOwner,
  createSessionRecord,
  registerMember,
  registerOwner,
} from '@/lib/server/authService';
import { writeSecretsFile } from '@/lib/server/interpreterSecretsStore';

type SuccessBody = {
  translatedText: string;
  detectedSourceLanguage: 'zh-TW' | 'id-ID';
  latencyMs: number;
};

type ErrorBody = { error: string };

function makeJson(body: unknown, init: { status?: number } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function fakeOpenAiCompletion(translatedText: string, detected: 'zh-TW' | 'id-ID'): Response {
  return makeJson({
    choices: [
      {
        message: {
          role: 'assistant',
          content: JSON.stringify({
            translatedText,
            detectedSourceLanguage: detected,
          }),
        },
      },
    ],
  });
}

function buildRequest(body: unknown, token: string): NextRequest {
  return new NextRequest('http://localhost/api/interpreter/text-translate', {
    method: 'POST',
    headers: {
      cookie: `lk_meet_session=${encodeURIComponent(token)}`,
      'content-type': 'application/json',
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('/api/interpreter/text-translate', () => {
  let tmpLab: string;
  let userToken: string;
  const prevEnv: Record<string, string | undefined> = {};

  function setEnv(key: string, value: string) {
    if (!(key in prevEnv)) prevEnv[key] = process.env[key];
    process.env[key] = value;
  }

  function unsetEnv(key: string) {
    if (!(key in prevEnv)) prevEnv[key] = process.env[key];
    delete process.env[key];
  }

  beforeAll(async () => {
    tmpLab = mkdtempSync(path.join(tmpdir(), 'meet-text-translate-test-'));
    setEnv('LIVEKIT_INTERPRETER_LAB_ROOT', tmpLab);
    setEnv('MEET_OWNER_SETUP_CODE', 'setup-secret-text');
    mkdirSync(path.join(tmpLab, 'data', 'auth'), { recursive: true });

    const owner = await registerOwner({
      username: 'text_owner',
      password: 'password123',
      displayName: '房主',
      ownerSetupCode: 'setup-secret-text',
    });
    const invite = await createInviteForOwner(owner, { maxUses: 1 });
    const member = await registerMember({
      username: 'text_member',
      password: 'password123',
      displayName: '一般人',
      inviteCode: invite.code,
    });
    userToken = (await createSessionRecord(member.id)).token;
  });

  afterAll(() => {
    rmSync(tmpLab, { recursive: true, force: true });
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-05-15T12:00:00.000Z'));
    rmSync(path.join(tmpLab, 'data', 'usage'), { recursive: true, force: true });
    rmSync(path.join(tmpLab, 'data', 'transcripts'), { recursive: true, force: true });
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await writeSecretsFile({ openaiApiKey: undefined, dailyTextTranslationLimit: undefined });
    unsetEnv('OPENAI_API_KEY');
    unsetEnv('OPENAI_TEXT_TRANSLATE_MODEL');
  });

  it('沒有 cookie 應回 401', async () => {
    const req = new NextRequest('http://localhost/api/interpreter/text-translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sourceText: '你好', targetLanguage: 'id-ID' }),
    });
    const res = await textTranslatePost(req);
    expect(res.status).toBe(401);
  });

  it('沒有 OpenAI key 應回 503 openai_key_missing', async () => {
    const res = await textTranslatePost(
      buildRequest({ sourceText: '你好', targetLanguage: 'id-ID' }, userToken),
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as ErrorBody;
    expect(body.error).toBe('openai_key_missing');
  });

  it('空 sourceText 應回 400 invalid_source_text', async () => {
    setEnv('OPENAI_API_KEY', 'sk-fake-1');
    const res = await textTranslatePost(
      buildRequest({ sourceText: '   ', targetLanguage: 'id-ID' }, userToken),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as ErrorBody;
    expect(body.error).toBe('invalid_source_text');
  });

  it('sourceText 超過 500 字元應回 400 invalid_source_text', async () => {
    setEnv('OPENAI_API_KEY', 'sk-fake-2');
    const res = await textTranslatePost(
      buildRequest({ sourceText: 'a'.repeat(501), targetLanguage: 'id-ID' }, userToken),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as ErrorBody;
    expect(body.error).toBe('invalid_source_text');
  });

  it('未知 targetLanguage 應回 400 invalid_target_language', async () => {
    setEnv('OPENAI_API_KEY', 'sk-fake-3');
    const res = await textTranslatePost(
      buildRequest({ sourceText: '你好', targetLanguage: 'fr-FR' }, userToken),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as ErrorBody;
    expect(body.error).toBe('invalid_target_language');
  });

  it('成功翻譯回傳 translatedText / detectedSourceLanguage / latencyMs，且寫入 JSONL（type: text）', async () => {
    setEnv('OPENAI_API_KEY', 'sk-fake-success');
    const fetchMock = vi.fn().mockResolvedValue(
      fakeOpenAiCompletion('Hari ini kita perlu memastikan waktu pengiriman.', 'zh-TW'),
    ) as Mock<typeof fetch>;
    vi.stubGlobal('fetch', fetchMock);

    const res = await textTranslatePost(
      buildRequest(
        {
          sourceText: '今天我們要確認出貨時間。',
          targetLanguage: 'id-ID',
          sourceLanguage: 'zh-TW',
          roomId: 'demo-room',
        },
        userToken,
      ),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as SuccessBody;
    expect(body.translatedText).toBe('Hari ini kita perlu memastikan waktu pengiriman.');
    expect(body.detectedSourceLanguage).toBe('zh-TW');
    expect(typeof body.latencyMs).toBe('number');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://api.openai.com/v1/chat/completions');
    const requestInit = init as RequestInit;
    expect(requestInit.method).toBe('POST');
    expect((requestInit.headers as Record<string, string>).Authorization).toBe(
      'Bearer sk-fake-success',
    );

    const dir = path.join(tmpLab, 'data', 'transcripts');
    const files = readdirSync(dir).filter((n) => n.endsWith('.jsonl'));
    expect(files.length).toBe(1);
    const written = readFileSync(path.join(dir, files[0]!), 'utf-8')
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(written.length).toBe(1);
    expect(written[0]!.type).toBe('text');
    expect(written[0]!.sourceText).toBe('今天我們要確認出貨時間。');
    expect(written[0]!.translatedText).toBe('Hari ini kita perlu memastikan waktu pengiriman.');
    expect(written[0]!.targetLanguage).toBe('id-ID');
    expect(written[0]!.sourceLanguage).toBe('zh-TW');
  });

  it('OpenAI 回 5xx 應回 502 openai_error，response 不洩漏原始 prompt', async () => {
    setEnv('OPENAI_API_KEY', 'sk-fake-fail');
    const fetchMock = vi
      .fn()
      .mockResolvedValue(makeJson({ error: { message: 'upstream down' } }, { status: 503 })) as Mock<typeof fetch>;
    vi.stubGlobal('fetch', fetchMock);

    const res = await textTranslatePost(
      buildRequest(
        { sourceText: '你好', targetLanguage: 'id-ID' },
        userToken,
      ),
    );
    expect(res.status).toBe(502);
    const body = (await res.json()) as ErrorBody;
    expect(body.error).toBe('openai_error');
    expect(JSON.stringify(body)).not.toContain('upstream down');
    expect(JSON.stringify(body)).not.toContain('你好');
  });

  it('當日翻譯次數超過 dailyTextTranslationLimit 應回 429 daily_limit_exceeded', async () => {
    setEnv('OPENAI_API_KEY', 'sk-fake-limit');
    await writeSecretsFile({ dailyTextTranslationLimit: 2 });

    const fetchMock = vi
      .fn()
      .mockImplementation(async () => fakeOpenAiCompletion('Halo', 'zh-TW')) as Mock<typeof fetch>;
    vi.stubGlobal('fetch', fetchMock);

    for (let i = 0; i < 2; i += 1) {
      const ok = await textTranslatePost(
        buildRequest({ sourceText: '你好', targetLanguage: 'id-ID' }, userToken),
      );
      expect(ok.status).toBe(200);
    }
    const blocked = await textTranslatePost(
      buildRequest({ sourceText: '你好', targetLanguage: 'id-ID' }, userToken),
    );
    expect(blocked.status).toBe(429);
    const body = (await blocked.json()) as ErrorBody;
    expect(body.error).toBe('daily_limit_exceeded');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
