export type ChatHistoryRow = {
  id: string;
  roomName: string;
  senderIdentity: string;
  senderName: string;
  message: string;
  timestamp: number;
  isLocal?: boolean;
  attributes?: Record<string, unknown>;
};
