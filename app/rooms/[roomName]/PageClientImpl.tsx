'use client';

import React from 'react';
import { DebugMode } from '@/lib/Debug';
import { KeyboardShortcuts } from '@/lib/KeyboardShortcuts';
import { RecordingIndicator } from '@/lib/RecordingIndicator';
import { SettingsMenu } from '@/lib/SettingsMenu';
import { ConnectionDetails } from '@/lib/types';
import { useMicAudioConstraints } from '@/hooks/useMicAudioConstraints';
import { connectRoomWithRetry } from '@/lib/connectRoomWithRetry';
import { LocalizedVideoConference } from '@/lib/LocalizedVideoConference';
import { zhTW } from '@/lib/i18n';
import {
  formatChatMessageLinks,
  LocalUserChoices,
  PreJoin,
  RoomContext,
} from '@livekit/components-react';
import {
  ExternalE2EEKeyProvider,
  RoomOptions,
  VideoCodec,
  VideoPresets,
  Room,
  DeviceUnsupportedError,
  RoomConnectOptions,
  RoomEvent,
  TrackPublishDefaults,
  VideoCaptureOptions,
} from 'livekit-client';
import { useRouter } from 'next/navigation';
import { useSetupE2EE } from '@/lib/useSetupE2EE';
import { useLowCPUOptimizer } from '@/lib/usePerfomanceOptimiser';
import {
  MeetAuthContext,
  type MeetAuthUser,
  type MeetAuthValue,
} from '@/components/meet/MeetAuthContext';
import { MeetVersionFooter } from '@/components/meet/MeetVersionFooter';
import { readStoredListenLanguage, readStoredSpeakLanguage } from '@/lib/interpreter/listenLanguage';
import {
  MEET_DISPLAY_NAME_MAX_LENGTH,
  readStoredMeetDisplayName,
  sanitizeDisplayName,
  writeStoredMeetDisplayName,
} from '@/lib/meet/displayName';
import { emitDisplayNamePreJoinSet } from '@/lib/meet/telemetry';

const CONN_DETAILS_ENDPOINT =
  process.env.NEXT_PUBLIC_CONN_DETAILS_ENDPOINT ?? '/api/connection-details';
const SHOW_SETTINGS_MENU = process.env.NEXT_PUBLIC_SHOW_SETTINGS_MENU == 'true';

const PREJOIN_DISPLAY_NAME_HINT_ATTR = 'data-meet-prejoin-display-name-hint';

/**
 * LiveKit `PreJoin` 沒有提供「在 username 欄位下方插提示」的介面；保留薄殼，
 * 用 layoutEffect 在 input 下方插一段 `<p>` 提示文字（自動帶入登入名稱）。
 *
 * 不再強制把欄位設成 readOnly；使用者可自訂本次會議顯示名稱，提交時取 trim 後的值
 * 經 `displayName` query 傳到 `/api/connection-details`，未填寫時 fallback 為登入名稱。
 */
function PreJoinUsernameHintShell(props: {
  hintText: string;
  maxLength: number;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const root = ref.current;
    const input = root?.querySelector<HTMLInputElement>('.lk-username-container input#username');
    if (!input) return;
    input.maxLength = props.maxLength;
    input.removeAttribute('readonly');
    input.removeAttribute('aria-readonly');
    input.title = '本次會議顯示名稱（最多 40 字）。其他人在房內看到的名稱即為這裡填的內容。';

    const container = input.closest('.lk-username-container');
    if (!container) return;
    let hint = container.querySelector<HTMLParagraphElement>(
      `p[${PREJOIN_DISPLAY_NAME_HINT_ATTR}]`,
    );
    if (!hint) {
      hint = document.createElement('p');
      hint.setAttribute(PREJOIN_DISPLAY_NAME_HINT_ATTR, '1');
      hint.style.cssText = [
        'margin:6px 0 0 0',
        'padding:0',
        'font-size:12px',
        'line-height:1.45',
        'color:#94a3b8',
        'text-align:left',
        'max-width:min(92vw,420px)',
      ].join(';');
      input.insertAdjacentElement('afterend', hint);
    }
    hint.textContent = props.hintText;

    return () => {
      hint?.remove();
    };
  }, [props.hintText, props.maxLength]);
  return <div ref={ref}>{props.children}</div>;
}

export function PageClientImpl(props: {
  roomName: string;
  region?: string;
  hq: boolean;
  codec: VideoCodec;
  singlePeerConnection: boolean;
}) {
  const router = useRouter();
  const [booting, setBooting] = React.useState(true);
  const [meetAuth, setMeetAuth] = React.useState<MeetAuthValue | null>(null);
  const [anon, setAnon] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [meRes, cfgRes] = await Promise.all([
          fetch('/api/auth/me', { credentials: 'include' }),
          fetch('/api/auth/config', { credentials: 'include' }),
        ]);
        const meJson = (await meRes.json()) as { user: MeetAuthUser | null };
        const cfgJson = (await cfgRes.json()) as {
          defaultRoomName: string;
          agentTargetRoom: string;
        };
        if (cancelled) return;
        if (!meJson.user) {
          setAnon(true);
          setMeetAuth(null);
          return;
        }
        setAnon(false);
        setMeetAuth({
          user: meJson.user,
          defaultRoomName: cfgJson.defaultRoomName,
          agentTargetRoom: cfgJson.agentTargetRoom,
        });
        if (props.roomName !== cfgJson.defaultRoomName) {
          router.replace(`/rooms/${encodeURIComponent(cfgJson.defaultRoomName)}`);
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [props.roomName, router]);

  React.useEffect(() => {
    if (!booting && anon) {
      router.replace('/');
    }
  }, [anon, booting, router]);

  const [preJoinChoices, setPreJoinChoices] = React.useState<LocalUserChoices | undefined>(
    undefined,
  );
  const loginDisplayName = meetAuth?.user.displayName?.trim() ?? '';
  /**
   * PreJoin 預設名稱：優先取上次 localStorage 保留的會議顯示名，否則 fallback 到登入帳號顯示名。
   * 注意：`useMemo` 故意只依賴 `loginDisplayName`，避免每次 render 因為 `localStorage` 取值不同
   * 而讓 `<PreJoin>` 重新 reset；上次儲存值只在帳號就緒後讀一次。
   */
  const preJoinDefaultUsername = React.useMemo(() => {
    const stored = readStoredMeetDisplayName();
    if (stored.length > 0) return stored;
    return loginDisplayName;
  }, [loginDisplayName]);
  const preJoinDefaults = React.useMemo(() => {
    return {
      username: preJoinDefaultUsername,
      videoEnabled: true,
      audioEnabled: true,
    };
  }, [preJoinDefaultUsername]);

  const [connectionDetails, setConnectionDetails] = React.useState<ConnectionDetails | undefined>(
    undefined,
  );

  const handlePreJoinSubmit = React.useCallback(
    async (values: LocalUserChoices) => {
      // 取使用者輸入；空字串時 fallback 為登入名稱，並寫回 localStorage 讓下次直接帶上次選擇。
      const trimmedInput = sanitizeDisplayName(values.username);
      const effectiveDisplayName = trimmedInput.length > 0 ? trimmedInput : loginDisplayName;
      writeStoredMeetDisplayName(trimmedInput);
      const normalized: LocalUserChoices = { ...values, username: effectiveDisplayName };
      setPreJoinChoices(normalized);
      const url = new URL(CONN_DETAILS_ENDPOINT, window.location.origin);
      url.searchParams.append('roomName', props.roomName);
      url.searchParams.append('listenLanguage', readStoredListenLanguage());
      // #103：把「我說的語言」一起送到 token metadata，Translator Agent 會依此決定
      // OpenAI Realtime Translation 的目標方向（zh-TW → id-ID 或反向）。
      url.searchParams.append('speakLanguage', readStoredSpeakLanguage());
      url.searchParams.append('displayName', effectiveDisplayName);
      if (props.region) {
        url.searchParams.append('region', props.region);
      }
      const connectionDetailsResp = await fetch(url.toString(), { credentials: 'include' });
      if (connectionDetailsResp.status === 401) {
        router.replace('/');
        return;
      }
      if (!connectionDetailsResp.ok) {
        const t = await connectionDetailsResp.text();
        throw new Error(t || `HTTP ${connectionDetailsResp.status}`);
      }
      const connectionDetailsData = (await connectionDetailsResp.json()) as ConnectionDetails;
      setConnectionDetails(connectionDetailsData);
      // PreJoin 完成才送 telemetry，避免使用者按 join 但 server 拒絕時也記到 metric。
      emitDisplayNamePreJoinSet({ length: effectiveDisplayName.length });
    },
    [loginDisplayName, props.roomName, props.region, router],
  );

  const handlePreJoinError = React.useCallback((e: unknown) => console.error(e), []);

  // 使用者沒填 username 時，後端會 fallback 為登入名稱，所以放寬條件：
  // - 有打字 → 必須 trim 後 1–40 字。
  // - 沒打字 → 仍須有登入 displayName 才能 fallback。
  const validatePreJoin = React.useCallback(
    (values: LocalUserChoices) => {
      const trimmed = sanitizeDisplayName(values.username);
      if (trimmed.length > 0) return trimmed.length <= MEET_DISPLAY_NAME_MAX_LENGTH;
      return loginDisplayName.length > 0;
    },
    [loginDisplayName],
  );

  if (booting || (meetAuth && props.roomName !== meetAuth.defaultRoomName)) {
    return (
      <main
        data-lk-theme="default"
        style={{ display: 'grid', placeItems: 'center', height: '100%' }}
      >
        <p style={{ color: '#e2e8f0' }}>{zhTW.common.loading}</p>
      </main>
    );
  }

  if (anon || !meetAuth) {
    return null;
  }

  /** 進房後隱藏：避免與 AI 面板「正在講話」等頂部 UI 重疊；PreJoin／連線前仍顯示。 */
  const showAgentLineBanner = connectionDetails === undefined || preJoinChoices === undefined;
  const agentLinePrefix = `Translator Agent 預設只加入伺服器 env 的 TARGET_ROOM（建議「${meetAuth.agentTargetRoom}」）；此頁固定房：${meetAuth.defaultRoomName}；`;

  return (
    <MeetAuthContext.Provider value={meetAuth}>
      <main data-lk-theme="default" style={{ height: '100%', position: 'relative' }}>
        {showAgentLineBanner && (
          <p
            className="lk-meet-agent-line-banner"
            style={{
              position: 'absolute',
              top: 8,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 5,
              fontSize: 11,
              opacity: 0.8,
              maxWidth: 'min(96vw, 720px)',
              textAlign: 'center',
              color: '#cbd5e1',
              pointerEvents: 'none',
            }}
          >
            {agentLinePrefix}
            <span className="lk-meet-agent-line-banner__e2ee">E2EE 預設啟用</span>。
          </p>
        )}
        {connectionDetails === undefined || preJoinChoices === undefined ? (
          <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
            <PreJoinUsernameHintShell
              hintText={zhTW.room.preJoinDisplayNameHint(loginDisplayName)}
              maxLength={MEET_DISPLAY_NAME_MAX_LENGTH}
            >
              <PreJoin
                defaults={preJoinDefaults}
                onSubmit={handlePreJoinSubmit}
                onValidate={validatePreJoin}
                onError={handlePreJoinError}
                joinLabel={zhTW.room.preJoinJoin}
                micLabel={zhTW.room.preJoinMic}
                camLabel={zhTW.room.preJoinCam}
                userLabel={zhTW.room.preJoinUsername}
                persistUserChoices={false}
              />
            </PreJoinUsernameHintShell>
          </div>
        ) : (
          <VideoConferenceComponent
            connectionDetails={connectionDetails}
            userChoices={preJoinChoices}
            fixedRoomName={meetAuth.defaultRoomName}
            meetUser={meetAuth.user}
            options={{
              codec: props.codec,
              hq: props.hq,
              singlePeerConnection: props.singlePeerConnection,
            }}
          />
        )}
        <div style={{ position: 'fixed', right: 12, bottom: 8, zIndex: 50 }}>
          <MeetVersionFooter style={{ color: '#94a3b8' }} />
        </div>
      </main>
    </MeetAuthContext.Provider>
  );
}

function VideoConferenceComponent(props: {
  userChoices: LocalUserChoices;
  connectionDetails: ConnectionDetails;
  fixedRoomName: string;
  meetUser: MeetAuthUser;
  options: {
    hq: boolean;
    codec: VideoCodec;
    singlePeerConnection: boolean;
  };
}) {
  const keyProvider = React.useMemo(() => new ExternalE2EEKeyProvider(), []);
  const { worker, e2eePassphrase } = useSetupE2EE();
  const e2eeEnabled = !!(e2eePassphrase && worker);

  const [e2eeSetupComplete, setE2eeSetupComplete] = React.useState(false);

  const [micAudioConstraints] = useMicAudioConstraints();

  const roomOptions = React.useMemo((): RoomOptions => {
    let videoCodec: VideoCodec | undefined = props.options.codec ? props.options.codec : 'vp9';
    if (e2eeEnabled && (videoCodec === 'av1' || videoCodec === 'vp9')) {
      videoCodec = undefined;
    }
    const videoCaptureDefaults: VideoCaptureOptions = {
      deviceId: props.userChoices.videoDeviceId ?? undefined,
      resolution: props.options.hq ? VideoPresets.h2160 : VideoPresets.h720,
    };
    const publishDefaults: TrackPublishDefaults = {
      dtx: false,
      videoSimulcastLayers: props.options.hq
        ? [VideoPresets.h1080, VideoPresets.h720]
        : [VideoPresets.h540, VideoPresets.h216],
      red: !e2eeEnabled,
      videoCodec,
    };
    return {
      videoCaptureDefaults: videoCaptureDefaults,
      publishDefaults: publishDefaults,
      audioCaptureDefaults: {
        deviceId: props.userChoices.audioDeviceId ?? undefined,
        // #102 follow-up：實測 dump WAV 統計後得到口譯場景最佳預設（見 useMicAudioConstraints）。
        // 使用者可在 AI 面板「進階音訊」覆蓋；改完需關 mic 再開才會生效。
        echoCancellation: micAudioConstraints.echoCancellation,
        autoGainControl: micAudioConstraints.autoGainControl,
        noiseSuppression: micAudioConstraints.noiseSuppression,
      },
      adaptiveStream: true,
      dynacast: true,
      e2ee: keyProvider && worker && e2eeEnabled ? { keyProvider, worker } : undefined,
      singlePeerConnection: props.options.singlePeerConnection,
    };
  }, [
    props.userChoices,
    props.options.hq,
    props.options.codec,
    props.options.singlePeerConnection,
    e2eeEnabled,
    keyProvider,
    worker,
    micAudioConstraints,
  ]);

  // 單一 Room 實例沿用至卸載；不把 roomOptions 列入依賴以免裝置變更時重造 Room。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const room = React.useMemo(() => new Room(roomOptions), []);

  const connectOptions = React.useMemo((): RoomConnectOptions => {
    return {
      autoSubscribe: true,
    };
  }, []);

  const router = useRouter();
  const [deviceNotice, setDeviceNotice] = React.useState<string | null>(null);
  /** #102 follow-up：LiveKit 信令連線（含一次自動 retry）最終失敗時顯示。 */
  const [connectFatal, setConnectFatal] = React.useState<string | null>(null);
  const handleOnLeave = React.useCallback(() => router.push('/'), [router]);
  const classifyMediaError = React.useCallback((error: Error): string | null => {
    const name = (error as DOMException | undefined)?.name ?? '';
    const msg = (error.message ?? '').toLowerCase();
    if (
      name === 'NotFoundError' ||
      msg.includes('requested device not found') ||
      msg.includes('not found')
    ) {
      return zhTW.room.deviceNotFound;
    }
    if (name === 'NotAllowedError' || msg.includes('permission')) {
      return zhTW.room.devicePermissionDenied;
    }
    if (name === 'NotReadableError' || msg.includes('in use') || msg.includes('busy')) {
      return zhTW.room.deviceInUse;
    }
    return null;
  }, []);
  const handleError = React.useCallback(
    (error: Error) => {
      console.error(error);
      const friendly = classifyMediaError(error);
      if (friendly) {
        setDeviceNotice(friendly);
        return;
      }
      alert(zhTW.room.unexpectedError(error.message));
    },
    [classifyMediaError],
  );
  const handleEncryptionError = React.useCallback((error: Error) => {
    console.error(error);
    alert(zhTW.room.encryptionError(error.message));
  }, []);

  React.useEffect(() => {
    if (e2eeEnabled) {
      keyProvider
        .setKey(e2eePassphrase)
        .then(() => {
          room.setE2EEEnabled(true).catch((e) => {
            if (e instanceof DeviceUnsupportedError) {
              alert(zhTW.room.e2eeUnsupported);
              console.error(e);
            } else {
              throw e;
            }
          });
        })
        .then(() => setE2eeSetupComplete(true));
    } else {
      setE2eeSetupComplete(true);
    }
  }, [e2eeEnabled, room, e2eePassphrase, keyProvider]);

  const joinPosted = React.useRef(false);

  const postPresence = React.useCallback(
    async (type: 'join_room' | 'leave_room') => {
      try {
        await fetch('/api/auth/presence', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, roomName: props.fixedRoomName }),
        });
      } catch {
        /* ignore */
      }
    },
    [props.fixedRoomName],
  );

  React.useEffect(() => {
    const onConnected = () => {
      if (joinPosted.current) return;
      joinPosted.current = true;
      void postPresence('join_room');
    };
    room.on(RoomEvent.Connected, onConnected);
    return () => {
      room.off(RoomEvent.Connected, onConnected);
    };
  }, [room, postPresence]);

  React.useEffect(() => {
    const onLeavePresence = () => {
      void postPresence('leave_room');
    };
    room.on(RoomEvent.Disconnected, onLeavePresence);
    const onBeforeUnload = () => {
      void postPresence('leave_room');
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', onBeforeUnload);
    }
    return () => {
      room.off(RoomEvent.Disconnected, onLeavePresence);
      if (typeof window !== 'undefined') {
        window.removeEventListener('beforeunload', onBeforeUnload);
      }
    };
  }, [room, postPresence]);

  React.useEffect(() => {
    room.on(RoomEvent.Disconnected, handleOnLeave);
    room.on(RoomEvent.EncryptionError, handleEncryptionError);
    room.on(RoomEvent.MediaDevicesError, handleError);

    if (e2eeSetupComplete) {
      connectRoomWithRetry(
        room,
        props.connectionDetails.serverUrl,
        props.connectionDetails.participantToken,
        connectOptions,
      ).catch((error: unknown) => {
        const err = error instanceof Error ? error : new Error(String(error));
        console.error('[lk-connect] all retries exhausted', err);
        setConnectFatal(err.message || 'unknown');
      });
      if (props.userChoices.videoEnabled) {
        room.localParticipant.setCameraEnabled(true).catch((error) => {
          handleError(error);
        });
      }
      if (props.userChoices.audioEnabled) {
        room.localParticipant.setMicrophoneEnabled(true).catch((error) => {
          handleError(error);
        });
      }
    }
    return () => {
      room.off(RoomEvent.Disconnected, handleOnLeave);
      room.off(RoomEvent.EncryptionError, handleEncryptionError);
      room.off(RoomEvent.MediaDevicesError, handleError);
    };
  }, [
    e2eeSetupComplete,
    room,
    props.connectionDetails,
    props.userChoices,
    connectOptions,
    handleOnLeave,
    handleEncryptionError,
    handleError,
  ]);

  const lowPowerMode = useLowCPUOptimizer(room);

  React.useEffect(() => {
    if (lowPowerMode) {
      console.warn(zhTW.room.lowPowerMode);
    }
  }, [lowPowerMode]);

  return (
    <div className="lk-room-container">
      {connectFatal ? (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="lk-connect-fatal-title"
          data-testid="lk-connect-fatal"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(0,0,0,0.62)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <div
            style={{
              maxWidth: 480,
              width: '100%',
              background: '#1a1c23',
              border: '1px solid rgba(248,113,113,0.7)',
              borderRadius: 12,
              padding: '18px 20px',
              color: '#f8fafc',
              lineHeight: 1.55,
              boxShadow: '0 18px 38px rgba(0,0,0,0.55)',
            }}
          >
            <div
              id="lk-connect-fatal-title"
              style={{ fontSize: 16, fontWeight: 700, color: '#fecaca', marginBottom: 8 }}
            >
              {zhTW.room.connectFailedTitle}
            </div>
            <div style={{ fontSize: 13, color: '#e2e8f0', marginBottom: 14 }}>
              {zhTW.room.connectFailedBody(connectFatal)}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setConnectFatal(null)}
                style={{
                  background: 'transparent',
                  color: '#cbd5e1',
                  border: '1px solid rgba(148,163,184,0.5)',
                  borderRadius: 6,
                  padding: '6px 12px',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                {zhTW.room.connectFailedDismiss}
              </button>
              <button
                type="button"
                data-testid="lk-connect-fatal-reload"
                onClick={() => {
                  if (typeof window !== 'undefined') window.location.reload();
                }}
                style={{
                  background: '#dc2626',
                  color: '#fff',
                  border: '1px solid #ef4444',
                  borderRadius: 6,
                  padding: '6px 14px',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {zhTW.room.connectFailedReload}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {deviceNotice ? (
        <div
          role="status"
          style={{
            position: 'fixed',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: 'min(90vw, 640px)',
            zIndex: 1000,
            background: '#1f1f1f',
            border: '1px solid #f5b83d',
            color: '#ffe6a8',
            padding: '10px 14px',
            borderRadius: 8,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 12,
            boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
            lineHeight: 1.4,
            fontSize: 14,
          }}
        >
          <span style={{ flex: 1 }}>{deviceNotice}</span>
          <button
            type="button"
            onClick={() => setDeviceNotice(null)}
            style={{
              background: 'transparent',
              color: '#ffe6a8',
              border: '1px solid #f5b83d',
              borderRadius: 4,
              padding: '2px 8px',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {zhTW.room.deviceWarningDismiss}
          </button>
        </div>
      ) : null}
      <RoomContext.Provider value={room}>
        <KeyboardShortcuts />
        <LocalizedVideoConference
          chatMessageFormatter={formatChatMessageLinks}
          SettingsComponent={SHOW_SETTINGS_MENU ? SettingsMenu : undefined}
        />
        <DebugMode />
        <RecordingIndicator />
      </RoomContext.Provider>
    </div>
  );
}
