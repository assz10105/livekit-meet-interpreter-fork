'use client';

import * as React from 'react';
import {
  SpinnerIcon,
  Toast,
  useConnectionState,
  useRoomContext,
} from '@livekit/components-react';
import { ConnectionState, type Room } from 'livekit-client';
import { zhTW } from '@/lib/i18n';

export type LocalizedConnectionStateToastProps = React.HTMLAttributes<HTMLDivElement> & {
  room?: Room;
};

/** 行為對齊 `@livekit/components-react` 的 `ConnectionStateToast`，連線狀態改為繁中。 */
export function LocalizedConnectionStateToast({
  room,
  className,
  ...rest
}: LocalizedConnectionStateToastProps) {
  const contextRoom = useRoomContext();
  const resolvedRoom = room ?? contextRoom;
  const connectionState = useConnectionState(resolvedRoom);

  const body = React.useMemo(() => {
    switch (connectionState) {
      case ConnectionState.Reconnecting:
        return (
          <>
            <SpinnerIcon className="lk-spinner" /> {zhTW.connectionToast.reconnecting}
          </>
        );
      case ConnectionState.SignalReconnecting:
        return (
          <>
            <SpinnerIcon className="lk-spinner" /> {zhTW.connectionToast.signalReconnecting}
          </>
        );
      case ConnectionState.Connecting:
        return (
          <>
            <SpinnerIcon className="lk-spinner" /> {zhTW.connectionToast.connecting}
          </>
        );
      case ConnectionState.Disconnected:
        return zhTW.connectionToast.disconnected;
      default:
        return null;
    }
  }, [connectionState]);

  if (!body) {
    return null;
  }

  return (
    <Toast className={['lk-toast-connection-state', className].filter(Boolean).join(' ')} {...rest}>
      {body}
    </Toast>
  );
}
