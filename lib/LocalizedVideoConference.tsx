'use client';

import * as React from 'react';
import {
  ChatCloseIcon,
  ChatIcon,
  ChatToggle,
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
  useLocalParticipant,
  useCreateLayoutContext,
  useLayoutContext,
  useLocalParticipantPermissions,
  useMaybeLayoutContext,
  useParticipants,
  usePersistentUserChoices,
  usePinnedTracks,
  useSpeakingParticipants,
  useTracks,
  useMaybeRoomContext,
  type MessageDecoder,
  type MessageEncoder,
  type MessageFormatter,
  type VideoConferenceProps,
  type WidgetState,
} from '@livekit/components-react';
import { useRouter } from 'next/navigation';
import { RoomEvent, Track, type Participant } from 'livekit-client';
import { LocalizedConnectionStateToast } from '@/lib/LocalizedConnectionStateToast';
import { InterpreterPanel } from '@/components/interpreter/InterpreterPanel';
import { SubtitleBar } from '@/components/interpreter/SubtitleBar';
import { MeetDisplayNameEditor } from '@/components/meet/MeetDisplayNameEditor';
import { MeetDisplayNamePopover } from '@/components/meet/MeetDisplayNamePopover';
import { MeetLatencyBadge } from '@/components/meet/MeetLatencyBadge';
import { zhTW } from '@/lib/i18n';
import { isEqualTrackRef } from '@/lib/isEqualTrackRef';
import { useInterpreterMessages } from '@/hooks/useInterpreterMessages';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useResizablePanel } from '@/hooks/useResizablePanel';
import type { TranscriptEntry } from '@/lib/interpreter/types';
import type { ChatHistoryRow } from '@/lib/chatHistoryTypes';

/**
 * 安全離開按鈕：自行 await disconnect、設 timeout、無論成功或失敗都會回首頁。
 *
 * 行為：
 * 1. 第一次點擊：呼叫 `room.disconnect(true)` 並安排 800ms 後 hard navigate fallback。
 * 2. 1500ms 後若仍未跳走，顯示「離開似乎卡住了」對話框並提供強制回首頁。
 * 3. 第二次點擊（按鈕不會 disabled）→ 立刻 `window.location.assign('/')`。
 *
 * 解決使用者反映「離開鈕按下去就卡住」的問題：原版本因 disabled 不能再按，
 * 且只能等 2.5s timer 才彈強制回首頁。
 */
function SafeLeaveButton(props: { showIcon: boolean; showText: boolean }) {
  const room = useMaybeRoomContext();
  const router = useRouter();
  const [leaving, setLeaving] = React.useState(false);
  const [stuck, setStuck] = React.useState(false);
  const stuckTimerRef = React.useRef<number | null>(null);
  const hardNavTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (stuckTimerRef.current) window.clearTimeout(stuckTimerRef.current);
      if (hardNavTimerRef.current) window.clearTimeout(hardNavTimerRef.current);
    };
  }, []);

  const forceHome = React.useCallback(() => {
    if (typeof window !== 'undefined') {
      window.location.assign('/');
    } else {
      try {
        router.push('/');
      } catch {
        /* ignore */
      }
    }
  }, [router]);

  const goHome = React.useCallback(() => {
    try {
      router.push('/');
    } catch {
      /* ignore */
    }
    if (typeof window === 'undefined') return;
    if (hardNavTimerRef.current) window.clearTimeout(hardNavTimerRef.current);
    hardNavTimerRef.current = window.setTimeout(() => {
      if (window.location.pathname !== '/') {
        window.location.assign('/');
      }
    }, 800);
  }, [router]);

  const startLeave = React.useCallback(async () => {
    if (leaving) {
      // 第二次點擊：直接硬導向，不再等 LiveKit
      forceHome();
      return;
    }
    setLeaving(true);
    setStuck(false);
    if (stuckTimerRef.current) window.clearTimeout(stuckTimerRef.current);
    stuckTimerRef.current = window.setTimeout(() => setStuck(true), 1500);
    try {
      if (room) {
        await Promise.race([
          room.disconnect(true),
          new Promise<void>((resolve) => setTimeout(resolve, 1800)),
        ]);
      }
    } catch (err) {
      // eslint-disable-next-line no-console -- 留下訊息方便排錯
      console.warn('[leave] room.disconnect 失敗，仍會回首頁', err);
    }
    goHome();
  }, [forceHome, goHome, leaving, room]);

  return (
    <>
      <button
        type="button"
        className="lk-button lk-disconnect-button"
        aria-label={zhTW.conference.leave}
        title={leaving ? '再次點擊立即強制回首頁' : zhTW.conference.leave}
        onClick={() => void startLeave()}
        style={leaving ? { opacity: 0.85 } : undefined}
      >
        {props.showIcon && <LeaveIcon />}
        {props.showText && (leaving ? '離開中…（再按一次強制離開）' : zhTW.conference.leave)}
      </button>
      {stuck && (
        <div className="lk-leave-confirm" role="alertdialog" aria-modal="true">
          <div className="lk-leave-confirm__card">
            <div style={{ fontWeight: 700 }}>離開似乎卡住了</div>
            <div style={{ fontSize: 13, color: 'var(--ip-color-text-muted)' }}>
              LiveKit disconnect 還沒完成。可以選擇立刻強制回首頁，或關閉這個視窗繼續等待。
            </div>
            <div className="lk-leave-confirm__actions">
              <button
                type="button"
                className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
                onClick={() => setStuck(false)}
              >
                繼續等待
              </button>
              <button
                type="button"
                className="lk-3d-button lk-3d-button--danger lk-3d-button--small"
                onClick={forceHome}
              >
                強制回首頁
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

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

function formatChatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('zh-TW', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function formatChatDateLabel(ts: number): string {
  try {
    const d = new Date(ts);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) return '今天';
    return new Intl.DateTimeFormat('zh-TW', {
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    }).format(d);
  } catch {
    return '';
  }
}

/** 依 identity 把名稱對應到固定色彩 token，避免每次 render 都換色 */
function colorTokenForIdentity(identity: string): string {
  if (!identity) return 'a';
  let hash = 0;
  for (let i = 0; i < identity.length; i++) {
    hash = (hash * 31 + identity.charCodeAt(i)) | 0;
  }
  const tokens = ['a', 'b', 'c', 'd', 'e', 'f'];
  return tokens[Math.abs(hash) % tokens.length] ?? 'a';
}

function initialsOf(name: string | undefined): string {
  if (!name) return '?';
  const trimmed = name.trim();
  if (trimmed.length === 0) return '?';
  const ascii = trimmed.match(/[A-Za-z0-9]/g);
  if (ascii && ascii.length >= 2) return (ascii[0] + ascii[1]).toUpperCase();
  return trimmed.slice(0, 2);
}

function ChatMembersStrip(props: { speakingNow: Participant[] }) {
  const participants = useParticipants();
  const speakingIds = React.useMemo(
    () => new Set(props.speakingNow.map((p) => p.identity)),
    [props.speakingNow],
  );
  if (participants.length === 0) return null;
  return (
    <div className="lk-chat-members" aria-label="聊天室成員">
      <div className="lk-chat-members__count">
        <span>{participants.length}</span>
        <small>{participants.length > 1 ? '位成員' : '位成員'}</small>
      </div>
      <div className="lk-chat-members__chips">
        {participants.map((p) => {
          const tone = colorTokenForIdentity(p.identity);
          const speaking = speakingIds.has(p.identity);
          const display = p.name || p.identity;
          return (
            <div
              key={p.identity}
              className={`lk-chat-member lk-chat-member--tone-${tone}${speaking ? ' lk-chat-member--speaking' : ''}${p.isLocal ? ' lk-chat-member--local' : ''}`}
              title={display}
            >
              <span className="lk-chat-member__dot" aria-hidden />
              <span className="lk-chat-member__avatar" aria-hidden>
                {initialsOf(display)}
              </span>
              <span className="lk-chat-member__name">
                {display}
                {p.isLocal && <span className="lk-chat-member__badge">你</span>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StageMembersOverlay(props: { speakingNow: Participant[] }) {
  const participants = useParticipants();
  const visibleParticipants = React.useMemo(
    () => participants.filter((p) => !p.isAgent),
    [participants],
  );
  const speakingIds = React.useMemo(
    () => new Set(props.speakingNow.map((p) => p.identity)),
    [props.speakingNow],
  );
  const speakingNames = React.useMemo(
    () =>
      props.speakingNow
        .filter((p) => !p.isAgent)
        .map((p) => p.name || p.identity)
        .filter(Boolean),
    [props.speakingNow],
  );

  if (visibleParticipants.length === 0) return null;

  return (
    <div className="lk-stage-members-overlay" aria-label="目前在線成員與講話狀態">
      <div className="lk-stage-members-overlay__head">
        <span>目前在線 {visibleParticipants.length} 人</span>
        <small>
          {speakingNames.length > 0
            ? `正在講話：${speakingNames.slice(0, 3).join('、')}${speakingNames.length > 3 ? ` 等 ${speakingNames.length} 人` : ''}`
            : '等待發言'}
        </small>
      </div>
      <div className="lk-stage-members-overlay__chips">
        {visibleParticipants.map((p) => {
          const display = p.name || p.identity;
          const speaking = speakingIds.has(p.identity);
          return (
            <div
              key={p.identity}
              className={`lk-stage-member-chip${speaking ? ' lk-stage-member-chip--speaking' : ''}${p.isLocal ? ' lk-stage-member-chip--local' : ''}`}
              title={speaking ? `${display} 正在講話` : display}
            >
              <span className="lk-stage-member-chip__dot" aria-hidden />
              <span className="lk-stage-member-chip__name">{display}</span>
              {p.isLocal && <span className="lk-stage-member-chip__badge">你</span>}
              {speaking && <span className="lk-stage-member-chip__speaking">說話中</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChatTranslationLive(props: {
  partial?: TranscriptEntry | null;
  latestFinal?: TranscriptEntry | null;
}) {
  const live = props.partial ?? props.latestFinal ?? null;
  if (!live) return null;
  const isPartial = !!props.partial;
  const latencyLabel =
    live.latencyMs != null && Number.isFinite(live.latencyMs)
      ? `延遲 ${Math.round(live.latencyMs)} ms`
      : '延遲 -- ms';
  return (
    <div
      className={`lk-chat-translation${isPartial ? ' lk-chat-translation--live' : ''}`}
      aria-live="polite"
    >
      <div className="lk-chat-translation__head">
        <span className="lk-chat-translation__pulse" aria-hidden />
        <strong>{live.speakerName || '某人'}</strong>
        <span className="lk-chat-translation__lang">
          {live.sourceLanguage} → {live.targetLanguage}
        </span>
        <span className="lk-chat-translation__latency" title="AI 翻譯延遲（估算）">
          {latencyLabel}
        </span>
        <span className="lk-chat-translation__status">
          {isPartial ? '翻譯中…' : '剛剛完成'}
        </span>
      </div>
      {live.sourceText && (
        <div className="lk-chat-translation__source">{live.sourceText}</div>
      )}
      {live.translatedText && (
        <div className="lk-chat-translation__translated">{live.translatedText}</div>
      )}
    </div>
  );
}

const CHAT_GROUP_GAP_MS = 60_000;

let mentionPingAudioCtx: AudioContext | null = null;
let lastMentionPingAt = 0;

function playMentionPing() {
  if (typeof window === 'undefined') return;
  const now = performance.now();
  if (now - lastMentionPingAt < 280) return;
  lastMentionPingAt = now;
  try {
    const AnyWin = window as unknown as {
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctx = window.AudioContext ?? AnyWin.webkitAudioContext;
    if (!Ctx) return;
    if (!mentionPingAudioCtx || mentionPingAudioCtx.state === 'closed') {
      mentionPingAudioCtx = new Ctx();
    }
    const ctx = mentionPingAudioCtx;
    void ctx.resume?.();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    const t0 = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.07, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.11);
  } catch {
    /* ignore */
  }
}

function messageMentionsPingTarget(
  raw: string,
  localIdentity: string,
  localDisplayName: string,
): boolean {
  const re = /@([^\s@]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const t = m[1].toLowerCase();
    if (t === 'all') return true;
    if (localIdentity && t === localIdentity.toLowerCase()) return true;
    const ln = localDisplayName.trim().toLowerCase();
    if (ln && t === ln) return true;
  }
  return false;
}

function viewerSeesSelfOrAllMention(
  raw: string,
  localIdentity: string,
  localDisplayName: string,
): boolean {
  return messageMentionsPingTarget(raw, localIdentity, localDisplayName);
}

type ChatLine = {
  id: string;
  timestamp: number;
  message: string;
  editTimestamp?: number;
  from: { identity: string; name: string; isLocal: boolean };
};

function stableChatId(
  id: string | undefined,
  timestamp: number,
  identity: string,
  message: string,
): string {
  if (id && id.length > 0) return id;
  return `gen-${timestamp}-${identity}-${message.slice(0, 24)}`;
}

function liveMessageToLine(m: {
  id?: string;
  timestamp: number;
  message: string;
  editTimestamp?: number;
  from?: { identity?: string; name?: string; isLocal?: boolean } | null;
}): ChatLine {
  const identity = m.from?.identity ?? 'unknown';
  return {
    id: stableChatId(m.id, m.timestamp, identity, m.message),
    timestamp: m.timestamp,
    message: m.message,
    editTimestamp: m.editTimestamp,
    from: {
      identity,
      name: m.from?.name || identity,
      isLocal: m.from?.isLocal === true,
    },
  };
}

function historyRowToLine(row: ChatHistoryRow): ChatLine {
  return {
    id: row.id,
    timestamp: row.timestamp,
    message: row.message,
    from: {
      identity: row.senderIdentity,
      name: row.senderName || row.senderIdentity,
      isLocal: row.isLocal === true,
    },
  };
}

function mergeHistoryAndLive(history: ChatHistoryRow[], live: ChatLine[]): ChatLine[] {
  const map = new Map<string, ChatLine>();
  for (const row of history) {
    map.set(row.id, historyRowToLine(row));
  }
  for (const line of live) {
    map.set(line.id, line);
  }
  return Array.from(map.values()).sort((a, b) => a.timestamp - b.timestamp);
}

function buildChatGroups(lines: ChatLine[]): ChatLine[][] {
  const groups: ChatLine[][] = [];
  for (const line of lines) {
    const prev = groups[groups.length - 1];
    const last = prev?.[prev.length - 1];
    const join =
      last &&
      last.from.identity === line.from.identity &&
      line.timestamp - last.timestamp < CHAT_GROUP_GAP_MS;
    if (join && prev) {
      prev.push(line);
    } else {
      groups.push([line]);
    }
  }
  return groups;
}

function renderChatMessageBody(
  raw: string,
  messageFormatter: MessageFormatter | undefined,
  participants: Array<{ identity: string; name?: string }>,
  localIdentity: string,
  localDisplayName: string,
): React.ReactNode {
  const formatted = messageFormatter != null ? messageFormatter(raw) : raw;
  const base = typeof formatted === 'string' ? formatted : String(formatted);
  if (typeof formatted !== 'string') return formatted;
  const parts = base.split(/(@[^\s@]+)/g);
  return parts.map((part, i) => {
    if (!part.startsWith('@')) return <React.Fragment key={i}>{part}</React.Fragment>;
    const token = part.slice(1);
    const lower = token.toLowerCase();
    if (lower === 'all') {
      return (
        <span key={i} className="lk-chat-mention lk-chat-mention--all">
          {part}
        </span>
      );
    }
    const li = localIdentity.toLowerCase();
    const ln = localDisplayName.trim().toLowerCase();
    if (li && lower === li) {
      return (
        <span key={i} className="lk-chat-mention lk-chat-mention--self">
          {part}
        </span>
      );
    }
    if (ln && lower === ln) {
      return (
        <span key={i} className="lk-chat-mention lk-chat-mention--self">
          {part}
        </span>
      );
    }
    const known = participants.find(
      (p) =>
        p.identity.toLowerCase() === lower || (p.name && p.name.toLowerCase() === lower),
    );
    if (known) {
      return (
        <span key={i} className="lk-chat-mention">
          {part}
        </span>
      );
    }
    return (
      <span key={i} className="lk-chat-mention lk-chat-mention--other">
        {part}
      </span>
    );
  });
}

function LocalizedChat(props: {
  style: React.CSSProperties;
  messageFormatter?: MessageFormatter;
  messageDecoder?: MessageDecoder;
  messageEncoder?: MessageEncoder;
  partialEntry?: TranscriptEntry | null;
  latestFinalEntry?: TranscriptEntry | null;
  speakingNow: Participant[];
  roomName: string;
  localIdentity: string;
  localDisplayName: string;
}) {
  const chatOptions = React.useMemo(
    () => ({
      messageDecoder: props.messageDecoder,
      messageEncoder: props.messageEncoder,
    }),
    [props.messageDecoder, props.messageEncoder],
  );
  const { chatMessages, send, isSending } = useChat(chatOptions);
  const participants = useParticipants();
  const listRef = React.useRef<HTMLUListElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const layout = useMaybeLayoutContext();
  const lastReadRef = React.useRef(0);
  const [error, setError] = React.useState<string | null>(null);
  const [historyRows, setHistoryRows] = React.useState<ChatHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [historyError, setHistoryError] = React.useState<string | null>(null);
  const persistedIdsRef = React.useRef(new Set<string>());
  const mentionPingSeenRef = React.useRef(new Set<string>());

  const participantMentionTargets = React.useMemo(
    () => participants.map((p) => ({ identity: p.identity, name: p.name })),
    [participants],
  );

  React.useEffect(() => {
    const room = props.roomName.trim();
    if (!room) {
      setHistoryRows([]);
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }
    const ac = new AbortController();
    setHistoryLoading(true);
    setHistoryError(null);
    void (async () => {
      try {
        const res = await fetch(
          `/api/chat/history?roomName=${encodeURIComponent(room)}&limit=200`,
          { signal: ac.signal },
        );
        if (!res.ok) {
          setHistoryError(`無法載入歷史（HTTP ${res.status}）`);
          setHistoryRows([]);
          return;
        }
        const data = (await res.json()) as { messages?: ChatHistoryRow[] };
        setHistoryRows(Array.isArray(data.messages) ? data.messages : []);
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        setHistoryError('無法載入聊天歷史');
        setHistoryRows([]);
      } finally {
        if (!ac.signal.aborted) setHistoryLoading(false);
      }
    })();
    return () => ac.abort();
  }, [props.roomName]);

  const liveLines = React.useMemo(
    () => chatMessages.map((m) => liveMessageToLine(m)),
    [chatMessages],
  );

  const mergedLines = React.useMemo(
    () => mergeHistoryAndLive(historyRows, liveLines),
    [historyRows, liveLines],
  );

  const groups = React.useMemo(() => buildChatGroups(mergedLines), [mergedLines]);

  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [
    mergedLines.length,
    props.partialEntry?.id,
    props.latestFinalEntry?.id,
    groups.length,
  ]);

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
    const unread = chatMessages.filter(
      (m) => !lastReadRef.current || m.timestamp > lastReadRef.current,
    ).length;
    if (unread > 0 && widget.state?.unreadMessages !== unread) {
      widget.dispatch?.({ msg: 'unread_msg', count: unread });
    }
  }, [chatMessages, layout]);

  React.useEffect(() => {
    const room = props.roomName.trim();
    if (!room) return;
    for (const m of chatMessages) {
      const line = liveMessageToLine(m);
      if (persistedIdsRef.current.has(line.id)) continue;
      persistedIdsRef.current.add(line.id);
      void fetch('/api/chat/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomName: room,
          id: line.id,
          senderIdentity: line.from.identity,
          senderName: line.from.name,
          message: line.message,
          timestamp: line.timestamp,
          isLocal: line.from.isLocal,
        }),
      }).catch(() => {
        persistedIdsRef.current.delete(line.id);
      });
    }
  }, [chatMessages, props.roomName]);

  React.useEffect(() => {
    const id = props.localIdentity;
    const name = props.localDisplayName;
    if (!id && !name.trim()) return;
    for (const m of chatMessages) {
      const line = liveMessageToLine(m);
      if (line.from.isLocal) continue;
      if (mentionPingSeenRef.current.has(line.id)) continue;
      mentionPingSeenRef.current.add(line.id);
      if (messageMentionsPingTarget(m.message, id, name)) {
        playMentionPing();
      }
    }
  }, [chatMessages, props.localIdentity, props.localDisplayName]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = inputRef.current?.value ?? '';
    if (!inputRef.current || value.trim() === '') return;
    setError(null);
    try {
      await send(value);
      inputRef.current.value = '';
      inputRef.current.focus();
    } catch (err) {
      const message = err instanceof Error ? err.message : '送出失敗，請再試一次';
      setError(message);
    }
  }

  const showEmpty =
    mergedLines.length === 0 && !props.partialEntry && !historyLoading;

  const messageList = React.useMemo(() => {
    const nodes: React.ReactNode[] = [];
    let lastDay = '';
    for (const group of groups) {
      const first = group[0];
      if (!first) continue;
      const dayKey = new Date(first.timestamp).toDateString();
      if (dayKey !== lastDay) {
        lastDay = dayKey;
        nodes.push(
          <li key={`day-${dayKey}-${first.id}`} className="lk-chat-day" aria-hidden>
            <span>{formatChatDateLabel(first.timestamp)}</span>
          </li>,
        );
      }
      const tone = colorTokenForIdentity(first.from.identity);
      nodes.push(
        <li key={first.id} className="lk-chat-message-group" data-tone={tone}>
          <div
            className={`lk-chat-message-group__inner${first.from.isLocal ? ' lk-chat-message-group__inner--local' : ''}`}
          >
            {group.map((entry, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === group.length - 1;
              const isLocal = entry.from.isLocal;
              const identity = entry.from.identity;
              const display = entry.from.name || identity;
              const mentioned =
                !isLocal &&
                viewerSeesSelfOrAllMention(entry.message, props.localIdentity, props.localDisplayName);
              const body = renderChatMessageBody(
                entry.message,
                props.messageFormatter,
                participantMentionTargets,
                props.localIdentity,
                props.localDisplayName,
              );
              return (
                <div
                  key={entry.id}
                  className={`lk-chat-row lk-chat-row--in-group${isLocal ? ' lk-chat-row--local' : ''}${mentioned ? ' lk-chat-row--mentioned' : ''}`}
                  data-tone={tone}
                >
                  {!isLocal && isFirst && (
                    <span
                      className={`lk-chat-row__avatar lk-chat-row__avatar--tone-${tone}`}
                      aria-hidden
                    >
                      {initialsOf(display)}
                    </span>
                  )}
                  {!isLocal && !isFirst && <span className="lk-chat-row__avatar-spacer" aria-hidden />}
                  <div className="lk-chat-row__body">
                    {isFirst && !isLocal && (
                      <div className={`lk-chat-row__name lk-chat-row__name--tone-${tone}`}>
                        {display}
                      </div>
                    )}
                    <div
                      className={`lk-chat-bubble lk-chat-bubble--tone-${tone}${isLocal ? ' lk-chat-bubble--local' : ''}`}
                      title={new Date(entry.timestamp).toLocaleString('zh-TW')}
                    >
                      <span className="lk-chat-bubble__message">{body}</span>
                    </div>
                    {isLast && (
                      <div className="lk-chat-row__time">
                        {formatChatTime(entry.timestamp)}
                        {entry.editTimestamp ? '（已編輯）' : null}
                      </div>
                    )}
                  </div>
                  {isLocal && isFirst && (
                    <span
                      className={`lk-chat-row__avatar lk-chat-row__avatar--tone-${tone} lk-chat-row__avatar--local`}
                      aria-hidden
                    >
                      {initialsOf(display)}
                    </span>
                  )}
                  {isLocal && !isFirst && <span className="lk-chat-row__avatar-spacer" aria-hidden />}
                </div>
              );
            })}
          </div>
        </li>,
      );
    }
    return nodes;
  }, [
    groups,
    props.messageFormatter,
    participantMentionTargets,
    props.localIdentity,
    props.localDisplayName,
  ]);

  return (
    <div className="lk-chat" style={props.style}>
      <div className="lk-chat-header">
        <div className="lk-chat-header__title">
          <span className="lk-chat-header__eyebrow">會議聊天</span>
          <strong>{zhTW.conference.chatTitle}</strong>
        </div>
        {layout && (
          <ChatToggle className="lk-close-button">
            <ChatCloseIcon />
          </ChatToggle>
        )}
      </div>

      <ChatMembersStrip speakingNow={props.speakingNow} />
      <ChatTranslationLive
        partial={props.partialEntry ?? null}
        latestFinal={props.latestFinalEntry ?? null}
      />

      <div className="lk-chat-meta-slot">
        {historyLoading && (
          <div className="lk-chat-history-status" aria-live="polite">
            正在載入聊天歷史…
          </div>
        )}
        {historyError && (
          <div className="lk-chat-history-status lk-chat-history-status--error" role="alert">
            {historyError}
          </div>
        )}
        {error && (
          <div className="lk-chat-error" role="alert">
            {error}
          </div>
        )}
      </div>

      <ul className="lk-list lk-chat-messages" ref={listRef}>
        {showEmpty && (
          <li className="lk-chat-empty">
            <div className="lk-chat-empty__title">還沒有訊息</div>
            <div className="lk-chat-empty__hint">
              在下方輸入文字後按「送出」，所有人都會即時收到。支援 @暱稱、@identity、@all；重新整理後會從本機歷史載入。
            </div>
          </li>
        )}
        {messageList}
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
          {isSending ? '送出中…' : zhTW.conference.chatSend}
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
  interpreterOpen?: boolean;
  onInterpreterToggle?: () => void;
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
      {props.onInterpreterToggle && (
        <button
          type="button"
          className="lk-button lk-interpreter-toggle"
          aria-pressed={props.interpreterOpen ? 'true' : 'false'}
          onClick={props.onInterpreterToggle}
          title={props.interpreterOpen ? '關閉 AI 控制面板' : '開啟 AI 控制面板'}
        >
          <span aria-hidden className="lk-interpreter-toggle__dot" />
          {showText ? (props.interpreterOpen ? '關閉 AI 面板' : 'AI 面板') : 'AI'}
        </button>
      )}
      {controls.leave && <SafeLeaveButton showIcon={showIcon} showText={showText} />}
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
  const { localParticipant } = useLocalParticipant();
  const localDisplayName = localParticipant?.name?.trim()
    ? (localParticipant.name as string)
    : (localParticipant?.identity ?? '');
  const [widgetState, setWidgetState] = React.useState<WidgetState>({
    showChat: false,
    unreadMessages: 0,
    showSettings: false,
  });
  const lastScreenShareRef = React.useRef<ReturnType<typeof useTracks>[number] | null>(null);
  const isNarrow = useMatchMedia('(max-width: 820px)');
  const [interpreterPref, setInterpreterPref] = useLocalStoragePreference(
    'lk-interpreter-panel-open',
    'auto',
    ['auto', 'open', 'closed'] as const,
  );
  const interpreterOpen =
    interpreterPref === 'auto' ? !isNarrow : interpreterPref === 'open';
  const setInterpreterOpen = React.useCallback(
    (next: boolean) => setInterpreterPref(next ? 'open' : 'closed'),
    [setInterpreterPref],
  );
  const toggleInterpreterOpen = React.useCallback(
    () => setInterpreterOpen(!interpreterOpen),
    [interpreterOpen, setInterpreterOpen],
  );
  const [selfViewMode, setSelfViewMode] = useLocalStoragePreference(
    'lk-interpreter-self-view-mode',
    'pip',
    ['hidden', 'pip', 'large'] as const,
  );
  const [subtitleMode, setSubtitleMode] = useLocalStoragePreference(
    'lk-interpreter-subtitle-mode',
    'compact',
    ['compact', 'full'] as const,
  );
  const interpreterPanel = useResizablePanel({
    storageKey: 'lk-interpreter-panel-width',
    /** 預設加寬：與 max 一併提高，避免桌面右欄過窄、狀態卡兩欄擠壓 */
    defaultWidth: 520,
    minWidth: 340,
    maxWidth: 960,
  });

  const interpreter = useInterpreterMessages(room);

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

  const isLocalCameraTrack = React.useCallback(
    (track: (typeof tracks)[number]) =>
      track.participant.isLocal &&
      (isTrackReference(track)
        ? track.publication.source === Track.Source.Camera
        : track.source === Track.Source.Camera),
    [],
  );

  const localCameraTrack = React.useMemo(() => tracks.find(isLocalCameraTrack), [isLocalCameraTrack, tracks]);
  const displayTracks = React.useMemo(
    () => tracks.filter((track) => !isLocalCameraTrack(track)),
    [isLocalCameraTrack, tracks],
  );
  const screenShareTracks = React.useMemo(
    () =>
      displayTracks
        .filter(isTrackReference)
        .filter((t) => t.publication.source === Track.Source.ScreenShare),
    [displayTracks],
  );

  const pinnedTracks = usePinnedTracks(layoutCtx);
  const pinnedTrack = pinnedTracks[0];
  const mainTrack = pinnedTrack && !isLocalCameraTrack(pinnedTrack) ? pinnedTrack : undefined;
  const carouselTracks = React.useMemo(
    () => displayTracks.filter((t) => (mainTrack ? !isEqualTrackRef(t, mainTrack) : true)),
    [displayTracks, mainTrack],
  );
  const showSelfView = !!localCameraTrack && selfViewMode !== 'hidden';
  const selfViewWidth = selfViewMode === 'large' ? 300 : 180;
  const canShowSidebar = interpreterOpen && !isNarrow;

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
      const replacement = displayTracks.find((t) => {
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
    displayTracks,
    mainTrack,
    screenShareTracks,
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

  // 取得目前正在說話的成員（已依音量排序），用於聊天面板與舞台 summary
  const speakingNow = useSpeakingParticipants();

  const showConferenceChrome = typeof document !== 'undefined';

  return (
    <div className="lk-video-conference" {...htmlProps}>
      {showConferenceChrome && (
        <LayoutContextProvider value={layoutCtx} onWidgetChange={onWidgetChange}>
          <div
            className="lk-interpreter-workspace"
            style={{
              display: 'grid',
              gridTemplateColumns: canShowSidebar ? `minmax(0, 1fr) ${interpreterPanel.width}px` : 'minmax(0, 1fr)',
              height: '100%',
              minHeight: 0,
              position: 'relative',
            }}
          >
            <div
              className="lk-video-conference-inner"
              style={{ minWidth: 0, minHeight: 0, position: 'relative' }}
            >
              <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
                {mainTrack ? (
                  <div className="lk-focus-layout-wrapper" style={{ height: '100%' }}>
                    <FocusLayoutContainer>
                      <GridLayout tracks={carouselTracks}>
                        <ParticipantTile />
                      </GridLayout>
                      <FocusLayout trackRef={mainTrack} />
                    </FocusLayoutContainer>
                  </div>
                ) : displayTracks.length > 0 ? (
                  <div className="lk-grid-layout-wrapper" style={{ height: '100%' }}>
                    <GridLayout tracks={displayTracks}>
                      <ParticipantTile />
                    </GridLayout>
                  </div>
                ) : (
                  <div className="lk-grid-layout-wrapper lk-empty-stage">
                    <div className="lk-empty-stage__inner">
                      <div className="lk-empty-stage__title">等待其他參與者</div>
                      <div className="lk-empty-stage__hint">
                        你的鏡頭已移到右下小窗；右側 AI 控制面板可以監看 OpenAI Key、Translator Agent 與字幕狀態。
                      </div>
                      <div className="lk-empty-stage__actions">
                        <button
                          type="button"
                          className="lk-3d-button lk-3d-button--primary lk-3d-button--small"
                          onClick={toggleInterpreterOpen}
                          aria-pressed={interpreterOpen ? 'true' : 'false'}
                        >
                          {interpreterOpen ? '關閉 AI 控制面板' : '開啟 AI 控制面板'}
                        </button>
                        <button
                          type="button"
                          className="lk-3d-button lk-3d-button--ghost lk-3d-button--small"
                          onClick={() =>
                            setSelfViewMode(
                              selfViewMode === 'hidden'
                                ? 'pip'
                                : selfViewMode === 'pip'
                                  ? 'large'
                                  : 'hidden',
                            )
                          }
                        >
                          {selfViewMode === 'hidden'
                            ? '顯示自拍'
                            : selfViewMode === 'pip'
                              ? '放大自拍'
                              : '隱藏自拍'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                <div
                  style={{
                    position: 'absolute',
                    top: 12,
                    left: 12,
                    zIndex: 12,
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                  }}
                >
                  <MeetLatencyBadge room={room} localParticipant={localParticipant} />
                  {isNarrow ? (
                    <MeetDisplayNamePopover localParticipant={localParticipant} />
                  ) : (
                    <MeetDisplayNameEditor variant="inline" localParticipant={localParticipant} />
                  )}
                  {localCameraTrack && (
                    <button
                      type="button"
                      className="lk-button lk-button-secondary"
                      onClick={() =>
                        setSelfViewMode(
                          selfViewMode === 'hidden' ? 'pip' : selfViewMode === 'pip' ? 'large' : 'hidden',
                        )
                      }
                      style={{ fontSize: 12, padding: '6px 10px' }}
                    >
                      {selfViewMode === 'hidden' ? '顯示自拍' : selfViewMode === 'pip' ? '放大自拍' : '隱藏自拍'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="lk-button lk-button-secondary"
                    onClick={() => setSubtitleMode(subtitleMode === 'compact' ? 'full' : 'compact')}
                    style={{ fontSize: 12, padding: '6px 10px' }}
                  >
                    字幕：{subtitleMode === 'compact' ? '精簡' : '完整'}
                  </button>
                </div>
                <StageMembersOverlay speakingNow={speakingNow} />
                {speakingNow.length > 0 && (
                  <div
                    className="lk-stage-speaking-summary"
                    role="status"
                    aria-live="polite"
                    title={speakingNow.map((p) => p.name || p.identity).join('、')}
                  >
                    <span className="lk-stage-speaking-summary__pulse" aria-hidden />
                    <span className="lk-stage-speaking-summary__label">正在講話</span>
                    <span className="lk-stage-speaking-summary__names">
                      {speakingNow
                        .slice(0, 3)
                        .map((p) => p.name || p.identity)
                        .join('、')}
                      {speakingNow.length > 3 && ` 等 ${speakingNow.length} 人`}
                    </span>
                  </div>
                )}
                {showSelfView && localCameraTrack && (
                  <div
                    className="lk-self-view-pip"
                    style={{
                      position: 'absolute',
                      right: 12,
                      bottom: 12,
                      zIndex: 11,
                      width: selfViewWidth,
                      maxWidth: '42vw',
                      aspectRatio: '16 / 10',
                      overflow: 'hidden',
                      borderRadius: 12,
                      border: '1px solid rgba(255,255,255,0.22)',
                      boxShadow: '0 12px 32px rgba(0,0,0,0.4)',
                      background: '#0f172a',
                    }}
                  >
                    <ParticipantTile trackRef={localCameraTrack} />
                  </div>
                )}
              </div>
              <SubtitleBar
                latest={interpreter.subtitleEntry}
                mode={subtitleMode}
                agentWireStatus={interpreter.agentWireStatus}
                agentLastSeenAt={interpreter.agentLastSeenAt}
                agentStatusDetail={interpreter.agentStatusDetail}
              />
              <LocalizedControlBar
                controls={{ chat: true, settings: !!SettingsComponent }}
                settingsEnabled={!!SettingsComponent}
                interpreterOpen={interpreterOpen}
                onInterpreterToggle={toggleInterpreterOpen}
              />
            </div>
            {interpreterOpen && (
              <div
                className="lk-interpreter-panel-shell"
                style={
                  isNarrow
                    ? {
                        position: 'fixed',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        height: 'min(72vh, 620px)',
                        zIndex: 45,
                        borderTop: '1px solid rgba(255,255,255,0.14)',
                        boxShadow: '0 -12px 32px rgba(0,0,0,0.45)',
                      }
                    : {
                        position: 'relative',
                        minWidth: 0,
                        minHeight: 0,
                        borderLeft: '1px solid rgba(255,255,255,0.12)',
                        boxShadow: '-4px 0 24px rgba(0,0,0,0.35)',
                      }
                }
              >
                {!isNarrow && (
                  <div
                    aria-label="調整 AI 面板寬度"
                    role="separator"
                    tabIndex={0}
                    onPointerDown={interpreterPanel.startResize}
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: -4,
                      width: 8,
                      cursor: 'col-resize',
                      zIndex: 46,
                    }}
                  />
                )}
                <InterpreterPanel
                  open={interpreterOpen}
                  onClose={() => setInterpreterOpen(false)}
                  entries={interpreter.finalEntries}
                  onClearDisplay={interpreter.clearLocalDisplay}
                  agentWireStatus={interpreter.agentWireStatus}
                  agentStatusDetail={interpreter.agentStatusDetail}
                  agentLastSeenAt={interpreter.agentLastSeenAt}
                  hasPartial={!!interpreter.partialEntry}
                  onDevSendFinal={interpreter.publishTestTranscriptFinal}
                  onDevSendAgentStatus={interpreter.publishTestAgentStatuses}
                  roomName={room?.name ?? ''}
                  partialLatencyMs={interpreter.partialEntry?.latencyMs}
                  speakingNow={speakingNow}
                  localParticipant={localParticipant}
                  textEntries={interpreter.textEntries}
                  publishLocalTextTranslation={interpreter.publishLocalTextTranslation}
                />
              </div>
            )}
          </div>
          <LocalizedChat
            style={{ display: widgetState.showChat ? 'grid' : 'none' }}
            messageFormatter={chatMessageFormatter}
            messageDecoder={chatMessageDecoder}
            messageEncoder={chatMessageEncoder}
            partialEntry={interpreter.partialEntry}
            latestFinalEntry={interpreter.latestFinalEntry}
            speakingNow={speakingNow}
            roomName={room?.name ?? ''}
            localIdentity={localParticipant?.identity ?? ''}
            localDisplayName={localDisplayName}
          />
          {SettingsComponent && (
            <div
              className="lk-settings-menu-modal"
              style={{ display: widgetState.showSettings ? 'block' : 'none' }}
            >
              <SettingsComponent />
            </div>
          )}
          {!interpreterOpen && isNarrow && (
            <button
              type="button"
              className="lk-interpreter-toggle-fab"
              aria-expanded={false}
              aria-controls="lk-interpreter-panel"
              onClick={() => setInterpreterOpen(true)}
              title="開啟 AI 控制面板"
            >
              <span aria-hidden className="lk-interpreter-toggle-fab__dot" />
              AI 控制面板
            </button>
          )}
        </LayoutContextProvider>
      )}
      <RoomAudioRenderer />
      <LocalizedConnectionStateToast />
    </div>
  );
}
