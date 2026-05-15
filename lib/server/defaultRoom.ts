/** 單一固定會議房名：與 docker `TARGET_ROOM` / Agent 預設一致。 */
export function getDefaultRoomName(): string {
  const a = process.env.TARGET_ROOM?.trim();
  if (a) return a;
  const b = process.env.NEXT_PUBLIC_DEFAULT_ROOM_NAME?.trim();
  if (b) return b;
  return 'interpreter-test';
}

export function getAgentTargetRoomHint(): string {
  return process.env.TARGET_ROOM?.trim() || getDefaultRoomName();
}
