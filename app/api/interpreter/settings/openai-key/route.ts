import { NextResponse } from 'next/server';

import { clearOpenAiKey, writeSecretsFile } from '@/lib/server/interpreterSecretsStore';
import { requireOwnerUser } from '@/lib/server/requireOwner';

export async function POST(request: Request) {
  const ownerGate = await requireOwnerUser(request);
  if (ownerGate instanceof NextResponse) return ownerGate;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  }
  const key = (body as { openaiApiKey?: unknown }).openaiApiKey;
  if (typeof key !== 'string' || !key.startsWith('sk-')) {
    return NextResponse.json({ error: 'invalid_key_format' }, { status: 400 });
  }
  await writeSecretsFile({ openaiApiKey: key.trim() });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const ownerGate = await requireOwnerUser(request);
  if (ownerGate instanceof NextResponse) return ownerGate;
  await clearOpenAiKey();
  return NextResponse.json({ ok: true });
}
