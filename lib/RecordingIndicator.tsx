import { useIsRecording } from '@livekit/components-react';
import * as React from 'react';
import toast from 'react-hot-toast';
import { zhTW } from '@/lib/i18n';

export function RecordingIndicator() {
  const isRecording = useIsRecording();
  const prevRecording = React.useRef(false);

  React.useEffect(() => {
    if (isRecording && !prevRecording.current) {
      toast(zhTW.recording.toastRecording, {
        duration: 3000,
        icon: '🎥',
        position: 'top-center',
        className: 'lk-button',
        style: {
          backgroundColor: 'var(--lk-danger3)',
          color: 'var(--lk-fg)',
        },
      });
    }
    prevRecording.current = isRecording;
  }, [isRecording]);

  return (
    <div
      style={{
        position: 'absolute',
        top: '0',
        left: '0',
        width: '100%',
        height: '100%',
        boxShadow: isRecording ? 'var(--lk-danger3) 0px 0px 0px 3px inset' : 'none',
        pointerEvents: 'none',
      }}
    ></div>
  );
}
