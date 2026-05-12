import { execFileSync } from 'child_process';

/** 偵測 `bws` 是否在 PATH 且可執行；不印出 stdout/stderr。 */
export function isBwsCliAvailable(): boolean {
  try {
    execFileSync('bws', ['--version'], {
      stdio: 'ignore',
      timeout: 2500,
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

export function isBwsAccessTokenConfigured(): boolean {
  return !!process.env.BWS_ACCESS_TOKEN?.trim();
}

export function isBwsProjectIdConfigured(): boolean {
  return !!process.env.BWS_PROJECT_ID?.trim();
}
