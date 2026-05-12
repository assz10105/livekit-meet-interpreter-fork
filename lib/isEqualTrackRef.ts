import {
  isTrackReference,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';

/** 與 `@livekit/components-core` 的 `isEqualTrackRef` 對齊，供自訂會議版面使用。 */
export function isEqualTrackRef(
  a: TrackReferenceOrPlaceholder | undefined,
  b: TrackReferenceOrPlaceholder | undefined,
): boolean {
  if (a === undefined || b === undefined) {
    return false;
  }
  if (isTrackReference(a) && isTrackReference(b)) {
    return a.publication.trackSid === b.publication.trackSid;
  }
  const id = (tr: TrackReferenceOrPlaceholder) =>
    isTrackReference(tr)
      ? `${tr.participant.identity}_${tr.publication.source}_${tr.publication.trackSid}`
      : `${tr.participant.identity}_${tr.source}_placeholder`;
  return id(a) === id(b);
}
