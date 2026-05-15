import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { NextResponse } from 'next/server';

/** 與 docker-compose meet 環境變數一致：repo 根下的 releases/android */
function releasesDir(): string {
  const raw = process.env.LIVEKIT_ANDROID_RELEASES_DIR?.trim();
  if (raw && raw.length > 0) {
    return path.resolve(raw);
  }
  return path.resolve(process.cwd(), '..', '..', 'releases', 'android');
}

export async function GET() {
  const filePath = path.join(releasesDir(), 'app-update.json');
  try {
    const raw = await readFile(filePath, 'utf8');
    return new NextResponse(raw, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'app-update.json not found', hint: 'Publish APK first (releases/android/app-update.json).' },
      { status: 404 },
    );
  }
}
