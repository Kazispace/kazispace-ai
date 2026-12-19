/**
 * @vitest-environment jsdom
 *
 * KAZI-1713 (real-iPad report, after #383): recording worked, but the speaking question's mic was a grey 16 px
 * icon next to 「录音作答」 — it read as switched off, and as "tap to record" when it is hold-to-talk. A tap opened
 * the microphone after the finger was already up, leaving 「松手发送」 waiting for a release that had happened.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MIN_HOLD_MS, VoiceRecordButton } from '@/components/chat/voice-record-button';
import { useUIStore } from '@/lib/store';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

let recorders: FakeRecorder[] = [];
class FakeRecorder {
  static isTypeSupported = (m: string) => m === 'audio/mp4';
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/mp4';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    recorders.push(this);
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['sound'], { type: 'audio/mp4' }) });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();
const getUserMedia = vi.fn();
const onRecordComplete = vi.fn();
let now = 1_000_000;
let box: HTMLDivElement;
let root: Root;

async function render(locale: 'en' | 'zh' = 'zh', variant: 'icon' | 'labelled' = 'labelled') {
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : zh} timeZone="UTC">
        <VoiceRecordButton onRecordComplete={onRecordComplete} variant={variant} />
      </NextIntlClientProvider>,
    ),
  );
}
const button = () => box.querySelector('button')!;
const fire = (el: EventTarget, type: string) => el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
const overlayShown = () => box.textContent!.includes(zh.spaces.releaseToSend);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  recorders = [];
  stopTrack.mockReset();
  onRecordComplete.mockReset();
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('AudioContext', undefined);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  useUIStore.setState({ toast: null } as never);
  box = document.createElement('div');
  document.body.appendChild(box);
  root = createRoot(box);
});

afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the speaking-question mic says what it is', () => {
  it('a filled pill that reads 「按住说话」, not a grey icon', async () => {
    await render('zh');
    expect(button().textContent).toBe('按住说话');
    expect(button().className).toContain('bg-primary');
    expect(button().className).not.toContain('text-workspace-muted');
  });

  it('English: "Hold to talk"', async () => {
    await render('en');
    expect(button().textContent).toBe('Hold to talk');
  });

  it('the composer keeps its quiet icon (no label)', async () => {
    await render('zh', 'icon');
    expect(button().textContent).toBe('');
    expect(button().getAttribute('aria-label')).toBe('按住说话');
  });

  it('a problem is written on the pill — a touch screen never shows a `title`', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await render('zh');
    await act(async () => void fire(button(), 'mousedown'));
    expect(button().getAttribute('data-error')).toBe('microphone_denied');
    expect(button().textContent).toBe('麦克风权限被拒绝');
  });
});

describe('hold to talk', () => {
  it('hold, then release ⇒ the clip is sent', async () => {
    await render();
    await act(async () => void fire(button(), 'mousedown'));
    expect(overlayShown()).toBe(true);
    now += MIN_HOLD_MS + 1500;
    await act(async () => void fire(window, 'mouseup'));
    expect(onRecordComplete).toHaveBeenCalledTimes(1);
    expect(overlayShown()).toBe(false);
  });

  it('released off the overlay (anywhere on the page) still ends it — no 60 s run to the cap', async () => {
    await render();
    await act(async () => void fire(button(), 'mousedown'));
    now += 2000;
    await act(async () => void fire(document.body, 'mouseup'));
    expect(onRecordComplete).toHaveBeenCalledTimes(1);
    expect(recorders[0].state).toBe('inactive');
  });

  it('a tap released before the microphone opens ⇒ nothing recording, nothing sent, the hold hint shown', async () => {
    let grant!: (s: unknown) => void;
    getUserMedia.mockReturnValue(new Promise((r) => (grant = r)));
    await render();
    await act(async () => void fire(button(), 'mousedown'));
    await act(async () => void fire(button(), 'mouseup'));
    await act(async () => grant({ getTracks: () => [{ stop: stopTrack }] }));
    expect(overlayShown()).toBe(false);
    expect(recorders[0]?.state ?? 'inactive').toBe('inactive');
    expect(stopTrack).toHaveBeenCalled();
    expect(onRecordComplete).not.toHaveBeenCalled();
    expect(useUIStore.getState().toast?.message).toBe('按住说话，松手发送');
  });

  it(`a press shorter than ${MIN_HOLD_MS} ms ⇒ cancelled with the hint, not an empty upload`, async () => {
    await render();
    await act(async () => void fire(button(), 'mousedown'));
    now += MIN_HOLD_MS - 100;
    await act(async () => void fire(window, 'mouseup'));
    expect(onRecordComplete).not.toHaveBeenCalled();
    expect(recorders[0].state).toBe('inactive');
    expect(useUIStore.getState().toast?.message).toBe('按住说话，松手发送');
  });
});
