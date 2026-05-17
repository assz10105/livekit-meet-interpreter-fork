/**
 * #105 Phase 2：多條翻譯語音軌（`translated-out-id` / `translated-out-zh`）的辨識與 listen 過濾。
 */

import type { AgentMicParticipantLike } from '@/lib/interpreter/interpreterAgentMic';
import {
  type ListenLanguageCode,
  LISTEN_LANGUAGES,
  normalizeListenLanguage,
} from '@/lib/interpreter/listenLanguage';
import { INTERPRETER_AGENT_PARTICIPANT_IDENTITY } from '@/lib/interpreter/messages';

export const TRANSLATED_AUDIO_TRACK_PREFIX = 'translated-out';

/** Agent 發布的翻譯語音軌名稱，例如 `translated-out-id`。 */
export function translatedAudioTrackName(targetIso: string): string {
  const iso = targetIso.trim().toLowerCase() || 'id';
  return `${TRANSLATED_AUDIO_TRACK_PREFIX}-${iso}`;
}

/** 從 trackName 解析 OpenAI ISO 主碼；legacy `translated-out` 回傳 null。 */
export function parseTranslatedTrackTargetIso(trackName: string | undefined): string | null {
  if (!trackName) return null;
  if (trackName === TRANSLATED_AUDIO_TRACK_PREFIX) return null;
  if (!trackName.startsWith(`${TRANSLATED_AUDIO_TRACK_PREFIX}-`)) return null;
  const iso = trackName.slice(TRANSLATED_AUDIO_TRACK_PREFIX.length + 1).toLowerCase();
  if (iso === 'id' || iso === 'zh' || iso === 'en' || iso === 'vi') return iso;
  return null;
}

export function openAiOutputLanguageForListen(listen: ListenLanguageCode): string {
  const opt = LISTEN_LANGUAGES.find((l) => l.code === listen);
  return opt?.openAiOutputLanguage ?? 'id';
}

export function openAiLanguageFromParticipantAttributes(
  attrs: Readonly<Record<string, string>> | null | undefined,
): string | null {
  const raw = attrs?.translatorTargetLanguage?.trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'id' || raw === 'zh' || raw === 'en' || raw === 'vi') return raw;
  const byBcp47 = LISTEN_LANGUAGES.find((l) => l.bcp47.toLowerCase() === raw || l.code.toLowerCase() === raw);
  return byBcp47?.openAiOutputLanguage ?? null;
}

export type TranslatedTrackProbe = {
  trackName?: string;
  participant?: AgentMicParticipantLike;
};

/** 是否為翻譯 TTS 軌（含 legacy 單軌 `translated-out`）。 */
export function trackRefIsTranslatedAudio(probe: TranslatedTrackProbe): boolean {
  const fromName = parseTranslatedTrackTargetIso(probe.trackName);
  if (fromName !== null) return true;
  if (probe.trackName === TRANSLATED_AUDIO_TRACK_PREFIX) return true;
  const p = probe.participant;
  if (!p) return false;
  if (p.identity === INTERPRETER_AGENT_PARTICIPANT_IDENTITY) {
    const attrs = p.attributes ?? {};
    if (attrs.translatorTrackType === 'translated-audio') return true;
    // 舊版：agent 身份 + 單一 translated-out 軌
    if (!probe.trackName || probe.trackName === TRANSLATED_AUDIO_TRACK_PREFIX) return true;
  }
  const attrs = p.attributes ?? {};
  return attrs.translatorTrackType === 'translated-audio';
}

/** 本機 listen 語言是否應播放此翻譯軌。 */
export function shouldPlayTranslatedTrackForListen(
  listenLanguage: ListenLanguageCode | undefined,
  probe: TranslatedTrackProbe,
): boolean {
  if (!trackRefIsTranslatedAudio(probe)) return true;
  const listenIso = openAiOutputLanguageForListen(normalizeListenLanguage(listenLanguage));
  const fromTrack = parseTranslatedTrackTargetIso(probe.trackName);
  if (fromTrack) return fromTrack === listenIso;
  const fromAttrs = openAiLanguageFromParticipantAttributes(probe.participant?.attributes ?? {});
  if (fromAttrs) return fromAttrs === listenIso;
  // legacy 單軌：無法區分時仍播放（與 Phase 1 相容）
  return true;
}
