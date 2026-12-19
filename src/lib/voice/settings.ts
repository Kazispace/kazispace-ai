/**
 * KAZI-1715 — one set of mic settings shared by every mic in the app (chat composer, exam speaking question,
 * radio players, Live room, Scenes, messages post form), remembered on this device.
 *
 * - `language`: the language speech recognition should expect. `auto` sends nothing and lets the server detect.
 *   Sent as the multipart form field `asr_language` (never a header: a new header needs a CORS change, and an
 *   unknown form field is ignored by a server that predates it).
 * - `holdToRecord`: `false` (default) = tap to start, tap again / Done to stop. `true` = press and hold, release
 *   to send, slide up to cancel.
 */
import { useSyncExternalStore } from 'react';

import { siteForRequest } from '@/lib/homepage-site';

export const ASR_LANGUAGES = ['en', 'zh', 'ru', 'kk', 'uz'] as const;
export type AsrLanguage = (typeof ASR_LANGUAGES)[number];
export type VoiceLanguage = 'auto' | AsrLanguage;

/** Each language named in itself, so a reader finds theirs whatever the page language is. */
export const ASR_LANGUAGE_NAMES: Record<AsrLanguage, string> = {
  en: 'English',
  zh: '中文',
  ru: 'Русский',
  kk: 'Қазақша',
  uz: 'Oʻzbekcha',
};

export interface VoiceSettings {
  language: VoiceLanguage;
  holdToRecord: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = { language: 'auto', holdToRecord: false };
export const VOICE_SETTINGS_KEY = 'kazi.voice.settings';
/** The multipart field the server reads (kazispace-backend, KAZI-1715). */
export const ASR_LANGUAGE_FIELD = 'asr_language';

function parse(raw: string | null): VoiceSettings {
  if (!raw) return DEFAULT_VOICE_SETTINGS;
  try {
    const v = JSON.parse(raw) as Partial<VoiceSettings>;
    const language: VoiceLanguage =
      v.language === 'auto' || (ASR_LANGUAGES as readonly string[]).includes(v.language as string)
        ? (v.language as VoiceLanguage)
        : DEFAULT_VOICE_SETTINGS.language;
    const holdToRecord = typeof v.holdToRecord === 'boolean' ? v.holdToRecord : DEFAULT_VOICE_SETTINGS.holdToRecord;
    return { language, holdToRecord };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

let cache: { raw: string | null; value: VoiceSettings } | null = null;
const listeners = new Set<() => void>();

function readStorage(): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(VOICE_SETTINGS_KEY);
  } catch {
    return null;
  }
}

export function getVoiceSettings(): VoiceSettings {
  const raw = readStorage();
  if (!cache || cache.raw !== raw) cache = { raw, value: parse(raw) };
  return cache.value;
}

export function setVoiceSettings(patch: Partial<VoiceSettings>): VoiceSettings {
  const next = { ...getVoiceSettings(), ...patch };
  try {
    window.localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Private mode / storage full: the choice still holds for this page.
    cache = { raw: JSON.stringify(next), value: next };
  }
  listeners.forEach((l) => l());
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key === VOICE_SETTINGS_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The shared settings, re-rendering when any mic's menu changes them. */
export function useVoiceSettings(): VoiceSettings {
  return useSyncExternalStore(subscribe, getVoiceSettings, () => DEFAULT_VOICE_SETTINGS);
}

/**
 * The China site's speech recognition (Qwen-Audio-3.0) auto-detects and must not be sent a language
 * (kazispace-backend `asr_service.py`), so the Language choice is not offered there.
 */
export function languageChoiceAvailable(): boolean {
  if (typeof window === 'undefined') return true;
  const site = new URLSearchParams(window.location.search).get('site');
  return siteForRequest(window.location.hostname, site).site !== 'cn';
}

/** Add `asr_language` to an upload when a language is chosen (and offered); Auto adds nothing. */
export function appendAsrLanguage(form: FormData, settings: VoiceSettings = getVoiceSettings()): FormData {
  if (settings.language !== 'auto' && languageChoiceAvailable()) {
    form.append(ASR_LANGUAGE_FIELD, settings.language);
  }
  return form;
}
