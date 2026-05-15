import fs from 'fs/promises';
import path from 'path';

import { NextResponse } from 'next/server';

import { getLabRoot } from '@/lib/server/labRoot';

type ExpoAppJson = {
  expo?: { version?: string; android?: { versionCode?: number } };
};

export async function GET() {
  const lab = getLabRoot();
  let expoVersion = '';
  let versionCode: number | null = null;
  try {
    const appJsonPath = path.join(lab, 'android-twa', 'app.json');
    const raw = await fs.readFile(appJsonPath, 'utf-8');
    const j = JSON.parse(raw) as ExpoAppJson;
    expoVersion = j.expo?.version ?? '';
    const vc = j.expo?.android?.versionCode;
    versionCode = typeof vc === 'number' ? vc : null;
  } catch {
    /* ignore */
  }

  let buildId = '';
  try {
    const bidPath = path.join(lab, 'workspace', 'livekit-meet-main', '.next', 'BUILD_ID');
    buildId = (await fs.readFile(bidPath, 'utf-8')).trim();
  } catch {
    /* ignore */
  }

  const commit =
    process.env.VERCEL_GIT_COMMIT_SHA?.trim() ||
    process.env.GIT_COMMIT_SHA?.trim() ||
    process.env.COMMIT_SHA?.trim() ||
    '';

  return NextResponse.json({
    expoVersion: expoVersion || null,
    androidVersionCode: versionCode,
    nextBuildId: buildId || null,
    commitSha: commit || null,
    label:
      expoVersion && versionCode != null
        ? `v${expoVersion} (android ${versionCode})`
        : expoVersion
          ? `v${expoVersion}`
          : buildId
            ? `build ${buildId.slice(0, 8)}`
            : 'dev',
  });
}
