import { randomUUID } from 'node:crypto';

import { NextResponse } from 'next/server';

import {
  INTERPRETER_TEXT_SOURCE_MAX_LENGTH,
  isInterpreterTextTargetLanguage,
  type InterpreterTextSourceLanguage,
  type InterpreterTextTargetLanguage,
} from '@/lib/interpreter/messages';
import { readSecretsFile, resolveOpenAiApiKey } from '@/lib/server/interpreterSecretsStore';
import { appendTextTranslation } from '@/lib/server/interpreterTranscriptsStore';
import {
  decrementDailyTextTranslationCount,
  incrementDailyTextTranslationCount,
} from '@/lib/server/interpreterTextTranslateUsage';
import { requireAuthUser } from '@/lib/server/requireOwner';

const ALLOWED_SOURCE: ReadonlySet<InterpreterTextSourceLanguage> = new Set(['zh-TW', 'id-ID', 'auto']);

type ParsedBody = {
  sourceText: string;
  targetLanguage: InterpreterTextTargetLanguage;
  sourceLanguage: InterpreterTextSourceLanguage;
  roomId?: string;
};

type ParseError = { error: string; status: number };

function parseBody(raw: unknown): ParsedBody | ParseError {
  if (!raw || typeof raw !== 'object') {
    return { error: 'invalid_body', status: 400 };
  }
  const obj = raw as Record<string, unknown>;
  const sourceText = typeof obj.sourceText === 'string' ? obj.sourceText : '';
  const trimmed = sourceText.trim();
  if (!trimmed || trimmed.length > INTERPRETER_TEXT_SOURCE_MAX_LENGTH) {
    return { error: 'invalid_source_text', status: 400 };
  }
  if (!isInterpreterTextTargetLanguage(obj.targetLanguage)) {
    return { error: 'invalid_target_language', status: 400 };
  }
  const rawSourceLang = obj.sourceLanguage ?? 'auto';
  if (typeof rawSourceLang !== 'string' || !ALLOWED_SOURCE.has(rawSourceLang as InterpreterTextSourceLanguage)) {
    return { error: 'invalid_source_language', status: 400 };
  }
  const roomId = typeof obj.roomId === 'string' && obj.roomId.trim() ? obj.roomId.trim() : undefined;
  return {
    sourceText: trimmed,
    targetLanguage: obj.targetLanguage,
    sourceLanguage: rawSourceLang as InterpreterTextSourceLanguage,
    roomId,
  };
}

function buildPrompt(body: ParsedBody): { system: string; user: string } {
  const targetLabel = body.targetLanguage === 'zh-TW' ? '繁體中文' : 'Bahasa Indonesia';
  const sourceHint =
    body.sourceLanguage === 'auto'
      ? '請先判斷輸入語言是繁體中文（zh-TW）還是印尼文（id-ID），再翻譯。'
      : `輸入語言是 ${body.sourceLanguage === 'zh-TW' ? '繁體中文' : '印尼文'}，請翻譯。`;
  const system =
    `You are a professional bilingual interpreter between Traditional Chinese (zh-TW) and Bahasa Indonesia (id-ID). ` +
    `${sourceHint} Output strict JSON object with two keys: ` +
    `\`detectedSourceLanguage\` (must be one of "zh-TW" or "id-ID") and ` +
    `\`translatedText\` (translation into ${targetLabel}). ` +
    `Do NOT include any explanation, markdown, or extra commentary.`;
  return { system, user: body.sourceText };
}

type OpenAiResponse = {
  choices?: Array<{ message?: { content?: unknown } }>;
};

function safeParseAssistant(content: unknown): { translatedText: string; detectedSourceLanguage: InterpreterTextTargetLanguage } | null {
  if (typeof content !== 'string') return null;
  try {
    const obj = JSON.parse(content) as Record<string, unknown>;
    const translated = obj.translatedText;
    const detected = obj.detectedSourceLanguage;
    if (typeof translated !== 'string' || translated.trim().length === 0) return null;
    if (!isInterpreterTextTargetLanguage(detected)) return null;
    return {
      translatedText: translated,
      detectedSourceLanguage: detected,
    };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const authGate = await requireAuthUser(request);
  if (authGate instanceof NextResponse) return authGate;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const parsed = parseBody(raw);
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const apiKey = await resolveOpenAiApiKey();
  if (!apiKey) {
    return NextResponse.json({ error: 'openai_key_missing' }, { status: 503 });
  }

  const secrets = await readSecretsFile();
  const limit = Math.max(1, secrets.dailyTextTranslationLimit ?? 200);
  const usedAfter = await incrementDailyTextTranslationCount();
  if (usedAfter > limit) {
    await decrementDailyTextTranslationCount();
    return NextResponse.json({ error: 'daily_limit_exceeded' }, { status: 429 });
  }

  const model = process.env.OPENAI_TEXT_TRANSLATE_MODEL?.trim() || secrets.textTranslateModel || 'gpt-4o-mini';
  const { system, user } = buildPrompt(parsed);

  const startedAt = Date.now();
  let upstream: Response;
  try {
    upstream = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.1,
        response_format: { type: 'json_object' },
      }),
      cache: 'no-store',
    });
  } catch {
    await decrementDailyTextTranslationCount();
    return NextResponse.json({ error: 'openai_error' }, { status: 502 });
  }

  if (!upstream.ok) {
    await decrementDailyTextTranslationCount();
    return NextResponse.json({ error: 'openai_error' }, { status: 502 });
  }

  let payload: OpenAiResponse;
  try {
    payload = (await upstream.json()) as OpenAiResponse;
  } catch {
    await decrementDailyTextTranslationCount();
    return NextResponse.json({ error: 'openai_error' }, { status: 502 });
  }

  const content = payload.choices?.[0]?.message?.content;
  const parsedAssistant = safeParseAssistant(content);
  if (!parsedAssistant) {
    await decrementDailyTextTranslationCount();
    return NextResponse.json({ error: 'openai_error' }, { status: 502 });
  }

  const latencyMs = Date.now() - startedAt;
  const detected: InterpreterTextTargetLanguage =
    parsed.sourceLanguage === 'auto' ? parsedAssistant.detectedSourceLanguage : parsed.sourceLanguage;

  const roomId = parsed.roomId ?? authGate.username;
  try {
    await appendTextTranslation({
      id: randomUUID(),
      roomId,
      senderId: authGate.id,
      senderName: authGate.displayName || authGate.username,
      sourceLanguage: parsed.sourceLanguage,
      targetLanguage: parsed.targetLanguage,
      detectedSourceLanguage: detected,
      sourceText: parsed.sourceText,
      translatedText: parsedAssistant.translatedText,
      latencyMs,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[text-translate] 寫入 JSONL 失敗（不擋翻譯結果）', err instanceof Error ? err.message : err);
  }

  return NextResponse.json({
    translatedText: parsedAssistant.translatedText,
    detectedSourceLanguage: detected,
    latencyMs,
  });
}
