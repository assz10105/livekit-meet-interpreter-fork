import path from 'path';

/** Meet 工作目錄為 `.../workspace/livekit-meet-main`，lab 根目錄為其上兩層。 */
export function getLabRoot(): string {
  const override = process.env.LIVEKIT_INTERPRETER_LAB_ROOT;
  if (override && override.trim()) {
    return path.resolve(override.trim());
  }
  return path.resolve(process.cwd(), '..', '..');
}

export function getInterpreterSecretsPath(): string {
  return path.join(getLabRoot(), 'data', 'settings', 'secrets.json');
}
