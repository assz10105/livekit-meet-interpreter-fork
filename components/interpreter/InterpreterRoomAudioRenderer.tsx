'use client';

import { AudioTrack, useRoomContext, useTracks } from '@livekit/components-react';
import { RoomEvent, Track } from 'livekit-client';
import * as React from 'react';
import { getListenLanguageFromParticipantMetadata } from '@/lib/interpreter/listenLanguage';
import {
  shouldPlayTranslatedTrackForListen,
  trackRefIsTranslatedAudio,
} from '@/lib/interpreter/translatedAudioTrack';
import {
  shouldSuppressSelfTranslatedAudio,
  translatedAudioVolume,
} from '@/lib/interpreter/suppressSelfTranslatedAudio';

/** React list key；對齊 `lib/isEqualTrackRef.ts`，不直接依賴 `@livekit/components-core`。 */
function audioTrackReactKey(participantIdentity: string, trackSid: string | undefined, source: string) {
  return `${participantIdentity}_${source}_${trackSid ?? 'nosid'}`;
}

/**
 * 取代預設 `RoomAudioRenderer`：一般遠端麥克風照常播放；
 * translator-agent 翻譯語音在「本機正在說話」時音量為 0，避免重複收音。
 */
export function InterpreterRoomAudioRenderer(props: {
  partialSpeakerId?: string;
}) {
  const room = useRoomContext();
  const localIdentity = room.localParticipant.identity;
  const listenLanguage = getListenLanguageFromParticipantMetadata(
    room.localParticipant.metadata,
  );

  const [activeSpeakerIdentities, setActiveSpeakerIdentities] = React.useState<string[]>(() =>
    room.activeSpeakers.map((p) => p.identity),
  );

  React.useEffect(() => {
    const sync = () => setActiveSpeakerIdentities(room.activeSpeakers.map((p) => p.identity));
    sync();
    room.on(RoomEvent.ActiveSpeakersChanged, sync);
    return () => {
      room.off(RoomEvent.ActiveSpeakersChanged, sync);
    };
  }, [room]);

  const suppressTranslated = shouldSuppressSelfTranslatedAudio({
    localIdentity,
    partialSpeakerId: props.partialSpeakerId,
    activeSpeakerIdentities,
  });

  const tracks = useTracks(
    [Track.Source.Microphone, Track.Source.ScreenShareAudio, Track.Source.Unknown],
    { updateOnlyOn: [], onlySubscribed: true, room },
  ).filter((ref) => !ref.participant.isLocal && ref.publication.kind === Track.Kind.Audio);

  return (
    <div style={{ display: 'none' }} aria-hidden>
      {tracks.map((trackRef) => {
        const probe = {
          trackName: trackRef.publication.trackName,
          participant: trackRef.participant,
        };
        const isTranslated = trackRefIsTranslatedAudio(probe);
        if (
          isTranslated &&
          !shouldPlayTranslatedTrackForListen(listenLanguage, probe)
        ) {
          return null;
        }
        const volume = translatedAudioVolume({
          isTranslatedAudio: isTranslated,
          suppress: suppressTranslated,
        });
        return (
          <AudioTrack
            key={audioTrackReactKey(
              trackRef.participant.identity,
              trackRef.publication.trackSid,
              trackRef.publication.source,
            )}
            trackRef={trackRef}
            volume={volume}
          />
        );
      })}
    </div>
  );
}
