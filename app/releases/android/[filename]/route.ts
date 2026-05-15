import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { NextResponse } from 'next/server';

function releasesDir(): string {
  const raw = process.env.LIVEKIT_ANDROID_RELEASES_DIR?.trim();
  if (raw && raw.length > 0) {
    return path.resolve(raw);
  }
  return path.resolve(process.cwd(), '..', '..', 'releases', 'android');
}

function safeApkName(name: string): string | null {
  const base = path.basename(name);
  if (!/\.apk$/i.test(base)) {
    return null;
  }
  if (base !== name || base.includes('..') || base.includes('/') || base.includes('\\')) {
    return null;
  }
  if (!/^livekit-interpreter-meet-\d+\.apk$/i.test(base)) {
    return null;
  }
  return base;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> },
) {
  const { filename } = await context.params;
  const safe = safeApkName(filename);
  if (!safe) {
    return NextResponse.json({ error: 'Invalid APK file name' }, { status: 400 });
  }
  const filePath = path.join(releasesDir(), safe);
  try {
    const buf = await readFile(filePath);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.android.package-archive',
        'Cache-Control': 'public, max-age=120',
      },
    });
  } catch {
    return NextResponse.json({ error: 'APK not found' }, { status: 404 });
  }
}
