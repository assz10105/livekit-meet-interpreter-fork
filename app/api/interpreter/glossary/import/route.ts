import { NextResponse } from 'next/server';

import { parseGlossaryCsv, readGlossary, writeGlossary, type GlossaryFile, type GlossaryTerm } from '@/lib/server/glossaryStore';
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
  const b = body as { terms?: unknown; importCsv?: unknown; replace?: unknown };
  if (typeof b.importCsv === 'string' && b.importCsv.trim()) {
    const imported = parseGlossaryCsv(b.importCsv);
    const base = await readGlossary();
    const replace = b.replace === true;
    const next: GlossaryFile = {
      version: 1,
      terms: replace ? imported : [...base.terms.filter((t) => t.enabled !== false), ...imported],
    };
    await writeGlossary(next);
    return NextResponse.json({ ok: true, count: next.terms.length });
  }
  if (!Array.isArray(b.terms)) {
    return NextResponse.json({ error: 'missing_terms' }, { status: 400 });
  }
  const terms = b.terms as GlossaryTerm[];
  await writeGlossary({ version: 1, terms });
  return NextResponse.json({ ok: true, count: terms.length });
}
