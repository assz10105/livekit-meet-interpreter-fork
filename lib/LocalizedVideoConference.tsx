'use client';

import * as React from 'react';
import {
  ChatCloseIcon,
  ChatEntry,
  ChatIcon,
  ChatToggle,
  DisconnectButton,
  FocusLayout,
  FocusLayoutContainer,
  GearIcon,
  GridLayout,
  isTrackReference,
  LayoutContextProvider,
  LeaveIcon,
  MediaDeviceMenu,
  ParticipantTile,
  RoomAudioRenderer,
  StartAudio,
  TrackToggle,
  useChat,
  useCreateLayoutContext,
  useLayoutContext,
  useLocalParticipantPermissions,
  useMaybeLayoutContext,
  usePersistentUserChoices,
  usePinnedTracks,
  useTracks,
  useMaybeRoomContext,
  type MessageDecoder,
  type MessageEncoder,
  type MessageFormatter,
  type VideoConferenceProps,
  type WidgetState,
} from '@livekit/components-react';
import { RoomEvent, Track } from 'livekit-client';
import { LocalizedConnectionStateToast } from '@/lib/LocalizedConnectionStateToast';
import { InterpreterPanel } from '@/components/interpreter/InterpreterPanel';
import { SubtitleBar } from '@/components/interpreter/SubtitleBar';
import { zhTW } from '@/lib/i18n';
import { createMockInterpreterTranscripts } from '@/lib/interpreter/mockData';
import type { TranscriptEntry } from '@/lib/interpreter/types';
import { isEqualTrackRef } from '@/lib/isEqualTrackRef';

function useMatchMedia(query: string): boolean {
  const get = () => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = React.useState(get);
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

function LocalizedChat(props: {
  style: React.CSSProperties;
  messageFormatter?: MessageFormatter;
  messageDecoder?: MessageDecoder;
  messageEncoder?: MessageEncoder;
}) {
  const { chatMessages, send, isSending } = useChat({
    messageDecoder: props.messageDecoder,
    messageEncoder: props.messageEncoder,
  });
  const listRef = React.useRef<HTMLUListElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const layout = useMaybeLayoutContext();
  const lastReadRef = React.useRef(0);

  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chatMessages]);

  React.useEffect(() => {
    if (!layout || chatMessages.length === 0) return;
    const { widget } = layout;
    const lastTs = chatMessages[chatMessages.length - 1]?.timestamp;
    if (
      widget.state?.showChat &&
      chatMessages.length > 0 &&
      lastTs !== undefined &&
      lastReadRef.current !== lastTs
    ) {
      lastReadRef.current = lastTs;
      return;
    }
    const unread = chatMessages.filter((m) => !lastReadRef.current || m.timestamp > lastReadRef.current).length;
    if (unread > 0 && widget.state?.unreadMessages !== unread) {
      widget.dispatch?.({ msg: 'unread_msg', count: unread });
    }
  }, [chatMessages, layout]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!inputRef.current || inputRef.current.value.trim() === '') return;
    await send(inputRef.current.value);
    inputRef.current.value = '';
    inputRef.current.focus();
  }

  return (
    <div {...props} className="lk-chat" style={props.style}>
      <div className="lk-chat-header">
        {zhTW.conference.chatTitle}
        {layout && (
          <ChatToggle className="lk-close-button">
            <ChatCloseIcon />
          </ChatToggle>
        )}
      </div>
      <ul className="lk-list lk-chat-messages" ref={listRef}>
        {chatMessages.map((entry, idx, arr) => {
          const prev = arr[idx - 1];
          const hideName = idx >= 1 && prev?.from === entry.from;
          const hideTimestamp =
            hideName && idx >= 1 && entry.timestamp - (prev?.timestamp ?? 0) < 60_000;
          return (
            <ChatEntry
              key={entry.id ?? idx}
              hideName={hideName}
              hideTimestamp={hideTimestamp}
              entry={entry}
              messageFormatter={props.messageFormatter}
            />
          );
        })}
      </ul>
      <form className="lk-chat-form" onSubmit={onSubmit}>
        <input
          className="lk-form-control lk-chat-form-input"
          disabled={isSending}
          ref={inputRef}
          type="text"
          placeholder={zhTW.conference.chatPlaceholder}
          onInput={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
        />
        <button type="submit" className="lk-button lk-chat-form-button" disabled={isSending}>
          {zhTW.conference.chatSend}
        </button>
      </form>
    </div>
  );
}

function LocalizedControlBar(props: {
  variation?: 'minimal' | 'verbose' | 'textOnly';
  controls?: {
    microphone?: boolean;
    camera?: boolean;
    screenShare?: boolean;
    chat?: boolean;
    settings?: boolean;
    leave?: boolean;
  };
  saveUserChoices?: boolean;
  settingsEnabled: boolean;
  onDeviceError?: (err: { source: Track.Source; error: Error }) => void;
}) {
  const layout = useMaybeLayoutContext();
  const showChatOpen = layout?.widget.state?.showChat ?? false;
  const mq = useMatchMedia(`(max-width: ${showChatOpen ? 1000 : 760}px)`);
  const variation = props.variation ?? (mq ? 'minimal' : 'verbose');
  const showIcon = variation === 'minimal' || variation === 'verbose';
  const showText = variation === 'textOnly' || variation === 'verbose';

  const permissions = useLocalParticipantPermissions();
  const canScreenShare =
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices &&
    !!navigator.mediaDevices.getDisplayMedia;

  const controls: {
    leave: boolean;
    microphone?: boolean;
    camera?: boolean;
    screenShare?: boolean;
    chat?: boolean;
    settings?: boolean;
  } = {
    leave: true,
    ...props.controls,
  };

  if (!permissions) {
    controls.camera = false;
    controls.chat = false;
    controls.microphone = false;
    controls.screenShare = false;
  } else {
    const canPub = (source: Track.Source) =>
      permissions.canPublish &&
      (permissions.canPublishSources.length === 0 ||
        (permissions.canPublishSources as readonly number[]).includes(source as unknown as number));

    controls.camera ??= canPub(Track.Source.Camera);
    controls.microphone ??= canPub(Track.Source.Microphone);
    controls.screenShare ??= canPub(Track.Source.ScreenShare);
    controls.chat ??= !!(permissions.canPublishData && props.controls?.chat);
  }

  const [screenShareActive, setScreenShareActive] = React.useState(false);
  const {
    saveAudioInputEnabled,
    saveVideoInputEnabled,
    saveAudioInputDeviceId,
    saveVideoInputDeviceId,
  } = usePersistentUserChoices({ preventSave: props.saveUserChoices === false });

  const onMicChange = React.useCallback(
    (enabled: boolean, userInitiated: boolean) => (userInitiated ? saveAudioInputEnabled(enabled) : null),
    [saveAudioInputEnabled],
  );
  const onCamChange = React.useCallback(
    (enabled: boolean, userInitiated: boolean) => (userInitiated ? saveVideoInputEnabled(enabled) : null),
    [saveVideoInputEnabled],
  );

  const layoutCtx = useLayoutContext();

  return (
    <div className="lk-control-bar">
      {controls.microphone && (
        <div className="lk-button-group">
          <TrackToggle
            source={Track.Source.Microphone}
            showIcon={showIcon}
            onChange={onMicChange}
            onDeviceError={(err) =>
              props.onDeviceError?.({ source: Track.Source.Microphone, error: err })
            }
          >
            {showText && zhTW.conference.microphone}
          </TrackToggle>
          <div className="lk-button-group-menu">
            <MediaDeviceMenu
              kind="audioinput"
              onActiveDeviceChange={(_kind, id) => saveAudioInputDeviceId(id ?? 'default')}
            />
          </div>
        </div>
      )}
      {controls.camera && (
        <div className="lk-button-group">
          <TrackToggle
            source={Track.Source.Camera}
            showIcon={showIcon}
            onChange={onCamChange}
            onDeviceError={(err) =>
              props.onDeviceError?.({ source: Track.Source.Camera, error: err })
            }
          >
            {showText && zhTW.conference.camera}
          </TrackToggle>
          <div className="lk-button-group-menu">
            <MediaDeviceMenu
              kind="videoinput"
              onActiveDeviceChange={(_kind, id) => saveVideoInputDeviceId(id ?? 'default')}
            />
          </div>
        </div>
      )}
      {controls.screenShare && canScreenShare && (
        <TrackToggle
          source={Track.Source.ScreenShare}
          captureOptions={{ audio: true, selfBrowserSurface: 'include' }}
          showIcon={showIcon}
          onChange={(enabled) => setScreenShareActive(enabled)}
          onDeviceError={(err) =>
            props.onDeviceError?.({ source: Track.Source.ScreenShare, error: err })
          }
        >
          {showText && (screenShareActive ? zhTW.conference.stopScreenShare : zhTW.conference.shareScreen)}
        </TrackToggle>
      )}
      {controls.chat && (
        <ChatToggle>
          {showIcon && <ChatIcon />}
          {showText && zhTW.conference.chat}
        </ChatToggle>
      )}
      {controls.settings && props.settingsEnabled && (
        <button
          type="button"
          className="lk-button lk-settings-toggle"
          aria-pressed={layoutCtx.widget.state?.showSettings ? 'true' : 'false'}
          onClick={() => layoutCtx.widget.dispatch?.({ msg: 'toggle_settings' })}
        >
          {showIcon && <GearIcon />}
          {showText && zhTW.conference.settings}
        </button>
      )}
      {controls.leave && (
        <DisconnectButton>
          {showIcon && <LeaveIcon />}
          {showText && zhTW.conference.leave}
        </DisconnectButton>
      )}
      <StartAudio label={zhTW.conference.startAudioLabel} />
    </div>
  );
}

/** 與 `@livekit/components-react` 的 `VideoConference` 結構對齊，控制列與聊天改為繁中。 */
export function LocalizedVideoConference({
  chatMessageFormatter,
  chatMessageDecoder,
  chatMessageEncoder,
  SettingsComponent,
  ...htmlProps
}: VideoConferenceProps) {
  const room = useMaybeRoomContext();
  const [widgetState, setWidgetState] = React.useState<WidgetState>({
    showChat: false,
    unreadMessages: 0,
    showSettings: false,
  });
  const [interpreterOpen, setInterpreterOpen] = React.useState(false);
  const [interpreterEntries, setInterpreterEntries] = React.useState<TranscriptEntry[]>([]);
  const lastScreenShareRef = React.useRef<ReturnType<typeof useTracks>[number] | null>(null);

  React.useEffect(() => {
    const name = room?.name;
    if (!name) return;
    setInterpreterEntries(createMockInterpreterTranscripts(name));
  }, [room?.name]);

  const latestSubtitleEntry = React.useMemo(() => {
    if (interpreterEntries.length === 0) return undefined;
    return interpreterEntries.reduce((best, cur) => (cur.createdAt >= best.createdAt ? cur : best), interpreterEntries[0]);
  }, [interpreterEntries]);

  const layoutCtx = useCreateLayoutContext();

  const trackSources: [{ source: Track.Source; withPlaceholder: true }, { source: Track.Source; withPlaceholder: false }] =
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ];

  const tracks = useTracks(trackSources, {
    updateOnlyOn: [RoomEvent.ActiveSpeakersChanged],
    onlySubscribed: false,
  });

  const screenShareTracks = tracks
    .filter(isTrackReference)
    .filter((t) => t.publication.source === Track.Source.ScreenShare);

  const pinnedTracks = usePinnedTracks(layoutCtx);
  const mainTrack = pinnedTracks[0];
  const carouselTracks = tracks.filter((t) => !isEqualTrackRef(t, mainTrack));

  React.useEffect(() => {
    const pinDispatch = layoutCtx.pin.dispatch;
    if (!pinDispatch) return;

    if (
      screenShareTracks.some((t) => t.publication.isSubscribed) &&
      lastScreenShareRef.current === null
    ) {
      pinDispatch({ msg: 'set_pin', trackReference: screenShareTracks[0] });
      lastScreenShareRef.current = screenShareTracks[0];
    } else if (
      lastScreenShareRef.current &&
      !screenShareTracks.some(
        (y) =>
          y.publication.trackSid === lastScreenShareRef.current?.publication?.trackSid,
      )
    ) {
      pinDispatch({ msg: 'clear_pin' });
      lastScreenShareRef.current = null;
    }

    if (mainTrack && !isTrackReference(mainTrack)) {
      const replacement = tracks.find((t) => {
        const tSource = isTrackReference(t) ? t.publication.source : t.source;
        return (
          t.participant.identity === mainTrack.participant.identity && tSource === mainTrack.source
        );
      });
      if (
        replacement !== mainTrack &&
        replacement &&
        isTrackReference(replacement)
      ) {
        pinDispatch({ msg: 'set_pin', trackReference: replacement });
      }
    }
  }, [
    layoutCtx.pin.dispatch,
    mainTrack,
    screenShareTracks,
    tracks,
  ]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof process === 'undefined') return;
    const env = process.env.NODE_ENV;
    if (env !== 'development') return;
    const el = document.querySelector('.lk-room-container');
    if (el && !getComputedStyle(el).getPropertyValue('--lk-has-imported-styles')) {
      // eslint-disable-next-line no-console -- mirror LiveKit dev warning
      console.warn(
        "It looks like you're not using the `@livekit/components-styles package`. To render the UI with the default styling, please import it in your layout or page.",
      );
    }
  }, []);

  const onWidgetChange = React.useCallback((state: WidgetState) => {
    setWidgetState(state);
  }, []);

  const showConferenceChrome = typeof document !== 'undefined';

  return (
    <div className="lk-video-conference" {...htmlProps}>
      {showConferenceChrome && (
        <LayoutContextProvider value={layoutCtx} onWidgetChange={onWidgetChange}>
          <div className="lk-video-conference-inner">
            {mainTrack ? (
              <div className="lk-focus-layout-wrapper">
                <FocusLayoutContainer>
                  <GridLayout tracks={carouselTracks}>
                    <ParticipantTile />
                  </GridLayout>
                  {mainTrack ? <FocusLayout trackRef={mainTrack} /> : null}
                </FocusLayoutContainer>
              </div>
            ) : (
              <div className="lk-grid-layout-wrapper">
                <GridLayout tracks={tracks}>
                  <ParticipantTile />
                </GridLayout>
              </div>
            )}
            <SubtitleBar latest={latestSubtitleEntry} />
            <LocalizedControlBar
              controls={{ chat: true, settings: !!SettingsComponent }}
              settingsEnabled={!!SettingsComponent}
            />
          </div>
          <LocalizedChat
            style={{ display: widgetState.showChat ? 'grid' : 'none' }}
            messageFormatter={chatMessageFormatter}
            messageDecoder={chatMessageDecoder}
            messageEncoder={chatMessageEncoder}
          />
          {SettingsComponent && (
            <div
              className="lk-settings-menu-modal"
              style={{ display: widgetState.showSettings ? 'block' : 'none' }}
            >
              <SettingsComponent />
            </div>
          )}
          <InterpreterPanel
            open={interpreterOpen}
            onClose={() => setInterpreterOpen(false)}
            entries={interpreterEntries}
            onClearDisplay={() => setInterpreterEntries([])}
          />
          <button
            type="button"
            className="lk-button lk-interpreter-toggle"
            aria-expanded={interpreterOpen}
            onClick={() => setInterpreterOpen((v) => !v)}
            style={{
              position: 'fixed',
              right: 12,
              bottom: 88,
              zIndex: 44,
              fontSize: 12,
              padding: '8px 12px',
              maxWidth: 'calc(100vw - 24px)',
            }}
          >
            {interpreterOpen ? '關閉 AI 面板' : 'AI 翻譯'}
          </button>
        </LayoutContextProvider>
      )}
      <RoomAudioRenderer />
      <LocalizedConnectionStateToast />
    </div>
  );
}
