/**
 * @vitest-environment jsdom
 *
 * KAZI-1713 — the shared recorder (chat composer mic + every exam's speaking answer) records on iPad.
 *
 * iPad browsers are all WebKit and record MP4 / AAC, not WebM. Before this fix the hook asked only for WebM, so
 * `new MediaRecorder` threw, the error was reported as `microphone_denied`, and the user could only type.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NextIntlClientProvider } from 'next-intl';
import { VoiceRecordButton } from '@/components/chat/voice-record-button';
import { useVoiceRecorder } from '@/hooks/use-voice-recorder';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';
import { regionAwareApiClient } from '@/lib/region';
import { transcribeVoice } from '@/lib/voice-input-api';

/** What this fake browser can record; WebKit on iPad: MP4 only. */
let supports: (m: string) => boolean = (m) => m === 'audio/mp4';
/** A WebKit recorder that throws for a type it cannot record, like Safari does. */
let throwsOnType = true;
let builtWith: (string | undefined)[] = [];

class FakeRecorder {
  static isTypeSupported = (m: string) => supports(m);
  state: 'inactive' | 'recording' = 'inactive';
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_s: unknown, opts?: { mimeType?: string }) {
    builtWith.push(opts?.mimeType);
    if (opts?.mimeType && throwsOnType && !supports(opts.mimeType)) {
      throw new DOMException('unsupported', 'NotSupportedError');
    }
    // A browser left to choose reports what it chose (Safari: audio/mp4).
    this.mimeType = opts?.mimeType ?? 'audio/mp4';
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['sound']) });
    this.onstop?.();
  }
}

let contextState: 'running' | 'suspended' = 'running';
const resume = vi.fn(() => Promise.resolve());
class FakeContext {
  state = contextState;
  resume = resume;
  createAnalyser() {
    return { fftSize: 256, getByteTimeDomainData(buf: Uint8Array) { buf.fill(128); } };
  }
  createMediaStreamSource() {
    return { connect() {} };
  }
  close() {
    return Promise.resolve();
  }
}
class BrokenContext {
  constructor() {
    throw new Error('no audio context here');
  }
}

const stopTrack = vi.fn();
const getUserMedia = vi.fn();
let api: ReturnType<typeof useVoiceRecorder>;

function Harness() {
  api = useVoiceRecorder();
  return null;
}

let container: HTMLDivElement;
let root: Root;

async function recordOnce(): Promise<Blob | null> {
  await act(async () => void (await api.startRecording()));
  let blob: Blob | null = null;
  await act(async () => {
    blob = await api.stopRecording();
  });
  return blob;
}

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  supports = (m) => m === 'audio/mp4';
  throwsOnType = true;
  builtWith = [];
  contextState = 'running';
  resume.mockClear();
  stopTrack.mockReset();
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () => root.render(<Harness />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('iPad (WebKit: MP4 only)', () => {
  it('records MP4 instead of failing as "microphone denied"', async () => {
    const blob = await recordOnce();
    expect(api.error).toBeNull();
    expect(builtWith).toEqual(['audio/mp4']);
    expect(blob).not.toBeNull();
    expect(blob!.type).toBe('audio/mp4');
    expect(stopTrack).toHaveBeenCalled();
  });

  it('the upload is named voice.m4a, which the server reads as MP4', async () => {
    const blob = await recordOnce();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: 'hi' }), { status: 200 }));
    vi.spyOn(regionAwareApiClient, 'fetch').mockImplementation(fetchMock);
    await transcribeVoice(blob!).catch(() => undefined);
    const body = fetchMock.mock.calls[0]?.[1]?.body as FormData | undefined;
    expect(body).toBeInstanceOf(FormData);
    expect((body!.get('file') as File).name).toBe('voice.m4a');
  });

  it('a browser that lists no type at all is left to choose, and still records', async () => {
    supports = () => false;
    const blob = await recordOnce();
    expect(builtWith).toEqual([undefined]);
    expect(api.error).toBeNull();
    expect(blob!.type).toBe('audio/mp4');
  });

  it('the level meter failing does not stop the recording', async () => {
    vi.stubGlobal('AudioContext', BrokenContext);
    const blob = await recordOnce();
    expect(api.error).toBeNull();
    expect(blob).not.toBeNull();
  });
});

describe('desktop (WebM) is unchanged', () => {
  it('still records Opus WebM first', async () => {
    supports = (m) => m === 'audio/webm;codecs=opus' || m === 'audio/webm';
    const blob = await recordOnce();
    expect(builtWith).toEqual(['audio/webm;codecs=opus']);
    expect(blob!.type).toBe('audio/webm;codecs=opus');
  });
});

describe('errors say which problem it is', () => {
  it('permission refused ⇒ microphone_denied', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await act(async () => void (await api.startRecording()));
    expect(api.error).toBe('microphone_denied');
    expect(api.isRecording).toBe(false);
  });

  it.each(['NotFoundError', 'NotReadableError'])(
    'no microphone / another app holds it (%s) ⇒ microphone_unavailable, ⛔ "not supported"',
    async (name) => {
      getUserMedia.mockRejectedValue(new DOMException('no', name));
      await act(async () => void (await api.startRecording()));
      expect(api.error).toBe('microphone_unavailable');
    },
  );

  it('granted but this browser cannot record ⇒ recording_unsupported, ⛔ "denied"', async () => {
    vi.stubGlobal(
      'MediaRecorder',
      class {
        static isTypeSupported = () => false;
        constructor() {
          throw new DOMException('unsupported', 'NotSupportedError');
        }
      },
    );
    await act(async () => void (await api.startRecording()));
    expect(api.error).toBe('recording_unsupported');
    expect(stopTrack).toHaveBeenCalled();
  });
});

describe('level meter on iOS', () => {
  it('a context that starts suspended (made after the await, outside the tap) is resumed', async () => {
    contextState = 'suspended';
    await recordOnce();
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('a running context is left alone', async () => {
    await recordOnce();
    expect(resume).not.toHaveBeenCalled();
  });
});

describe('the button says which problem it is, in the page language', () => {
  async function labelAfterFailure(locale: 'en' | 'zh', err: DOMException): Promise<string | null> {
    getUserMedia.mockRejectedValue(err);
    const box = document.createElement('div');
    const r = createRoot(box);
    await act(async () =>
      r.render(
        <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : zh} timeZone="UTC">
          <VoiceRecordButton onRecordComplete={() => undefined} />
        </NextIntlClientProvider>,
      ),
    );
    await act(async () => {
      box.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); // KAZI-1715: tap mode is the default
    });
    const label = box.querySelector('button[data-error]')?.getAttribute('aria-label') ?? null;
    act(() => r.unmount());
    return label;
  }

  it.each([
    ['en', 'NotAllowedError', 'Microphone access denied'],
    ['en', 'NotReadableError', en.spaces.voiceMicUnavailable],
    ['en', 'TypeError', 'Voice recording is not supported in this browser'],
    ['zh', 'NotAllowedError', '麦克风权限被拒绝'],
    ['zh', 'NotFoundError', zh.spaces.voiceMicUnavailable],
  ] as const)('%s · %s ⇒ %s', async (locale, name, expected) => {
    expect(await labelAfterFailure(locale, new DOMException('x', name))).toBe(expected);
  });
});
