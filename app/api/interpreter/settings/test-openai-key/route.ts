import { NextResponse } from 'next/server';

import { resolveOpenAiApiKey } from '@/lib/server/interpreterSecretsStore';
import { requireOwnerUser } from '@/lib/server/requireOwner';

/** 僅驗證 key 是否可用；不回傳 key 或上游 body。 */
export async function POST(request: Request) {
  const ownerGate = await requireOwnerUser(request);
  if (ownerGate instanceof NextResponse) return ownerGate;

  const key = await resolveOpenAiApiKey();
  if (!key) {
    return NextResponse.json({ ok: false, error: 'not_configured' }, { status: 400 });
  }
  try {
    const res = await fetch('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      return NextResponse.json({ ok: false, status: res.status }, { status: 502 });
    }
    return NextResponse.json({ ok: true, status: res.status });
  } catch {
    return NextResponse.json({ ok: false, error: 'network' }, { status: 502 });
  }
}
