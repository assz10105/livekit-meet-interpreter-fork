'use client';

import * as React from 'react';

export type MeetAuthUser = {
  id: string;
  username: string;
  displayName: string;
  role: 'owner' | 'member';
};

export type MeetAuthValue = {
  user: MeetAuthUser;
  defaultRoomName: string;
  agentTargetRoom: string;
};

export const MeetAuthContext = React.createContext<MeetAuthValue | null>(null);

export function useMeetAuth(): MeetAuthValue | null {
  return React.useContext(MeetAuthContext);
}
