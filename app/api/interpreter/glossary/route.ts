import { NextResponse } from 'next/server';

import { glossaryToCsv, readGlossary } from '@/lib/server/glossaryStore';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const format = (searchParams.get('format') ?? 'json').toLowerCase();
  const g = await readGlossary();
  if (format === 'csv') {
    return new NextResponse(glossaryToCsv(g), {
      status: 200,
      headers: { 'Content-Type': 'text/csv; charset=utf-8' },
    });
  }
  return NextResponse.json(g);
}
