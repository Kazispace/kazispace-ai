/**
 * @vitest-environment jsdom
 *
 * KAZI-1715 — the shared mic settings: one value per device, read by every mic, and the recognition language sent
 * to the server as the `asr_language` form field (nothing for Auto, nothing on the China site).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { regionAwareApiClient } from '@/lib/region';
import { transcribeVoice } from '@/lib/voice-input-api';
import { postLiveChunk } from '@/lib/radio/live-api';
import { postScenarioChunk } from '@/lib/scenario/api';
import { askRadioProgramAudio } from '@/lib/radio/player-api';
import { askRadioEpisodeAudio } from '@/lib/radio/serial-api';
import {
  ASR_LANGUAGE_FIELD,
  DEFAULT_VOICE_SETTINGS,
  VOICE_SETTINGS_KEY,
  appendAsrLanguage,
  getVoiceSettings,
  languageChoiceAvailable,
  setVoiceSettings,
} from '@/lib/voice/settings';

function goTo(search: string) {
  window.history.replaceState(null, '', `/${search}`);
}

beforeEach(() => {
  window.localStorage.clear();
  goTo('');
});
afterEach(() => {
  vi.restoreAllMocks();
  goTo('');
});

describe('the stored setting', () => {
  it('defaults: Auto language, tap to record (Hold to record off)', () => {
    expect(getVoiceSettings()).toEqual({ language: 'auto', holdToRecord: false });
    expect(DEFAULT_VOICE_SETTINGS).toEqual({ language: 'auto', holdToRecord: false });
  });

  it('a change is remembered on the device and merges with the rest', () => {
    setVoiceSettings({ language: 'ru' });
    setVoiceSettings({ holdToRecord: true });
    expect(JSON.parse(window.localStorage.getItem(VOICE_SETTINGS_KEY)!)).toEqual({ language: 'ru', holdToRecord: true });
    expect(getVoiceSettings()).toEqual({ language: 'ru', holdToRecord: true });
  });

  it('broken or unknown stored values fall back to the defaults, field by field', () => {
    window.localStorage.setItem(VOICE_SETTINGS_KEY, '{not json');
    expect(getVoiceSettings()).toEqual(DEFAULT_VOICE_SETTINGS);
    window.localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify({ language: 'fr', holdToRecord: true }));
    expect(getVoiceSettings()).toEqual({ language: 'auto', holdToRecord: true });
    window.localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify({ language: 'kk', holdToRecord: 'yes' }));
    expect(getVoiceSettings()).toEqual({ language: 'kk', holdToRecord: false });
  });
});

describe('asr_language on an upload', () => {
  const field = (f: FormData) => f.get(ASR_LANGUAGE_FIELD);

  it('Auto ⇒ no field (the server detects)', () => {
    expect(field(appendAsrLanguage(new FormData()))).toBeNull();
  });

  it('a chosen language ⇒ its ISO-639-1 code', () => {
    setVoiceSettings({ language: 'zh' });
    expect(field(appendAsrLanguage(new FormData()))).toBe('zh');
  });

  it('China site ⇒ the choice is not offered and nothing is sent (Qwen-Audio must not be told a language)', () => {
    setVoiceSettings({ language: 'en' });
    goTo('?site=cn');
    expect(languageChoiceAvailable()).toBe(false);
    expect(field(appendAsrLanguage(new FormData()))).toBeNull();
  });

  it('every mic upload carries it: chat / exam, radio programme and episode, Live room, Scenes', async () => {
    setVoiceSettings({ language: 'uz' });
    const bodies: FormData[] = [];
    vi.spyOn(regionAwareApiClient, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(init?.body as FormData);
      return new Response(JSON.stringify({ text: 'x' }), { status: 200 });
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(init?.body as FormData);
      return new Response(JSON.stringify({}), { status: 200 });
    });
    const audio = new Blob(['a'], { type: 'audio/mp4' });
    await transcribeVoice(audio).catch(() => undefined);
    await askRadioProgramAudio('p1', { requestId: 'r', positionMs: 0 }, audio, 1000, 'voice.m4a').catch(() => undefined);
    await askRadioEpisodeAudio('s1', 'p1', { requestId: 'r', seq: 0, mode: 'story' as never }, audio, 1000, 'voice.m4a').catch(
      () => undefined
    );
    const chunk = { sessionId: 's', turnId: 't', seq: 0, audio, durationMs: 500, final: true, mime: 'audio/mp4' };
    await postLiveChunk(chunk).catch(() => undefined);
    await postScenarioChunk(chunk).catch(() => undefined);
    const forms = bodies.filter((b) => b instanceof FormData);
    expect(forms.length).toBe(5);
    for (const f of forms) expect(f.get(ASR_LANGUAGE_FIELD)).toBe('uz');
    fetchSpy.mockRestore();
  });
});
