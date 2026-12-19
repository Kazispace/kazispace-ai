/**
 * @vitest-environment jsdom
 *
 * KAZI-1715 — Hold to record on the radio mic (story, programme, serial players): while the finger is down the
 * recorder does not end on a pause; the release sends; a release that is too short, or comes before the microphone
 * has opened, sends nothing.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useRadioMic } from '@/hooks/use-radio-mic';
import { MIN_HOLD_MS, SILENCE_AFTER_SPEECH_MS } from '@/lib/radio/voice';

// ── fakes: a stream, a recorder, and an analyser whose level the test sets ──────────────────────
let level = 0;
const tracks: { stopped: boolean }[] = [];
class FakeTrack {
  stopped = false;
  constructor() {
    tracks.push(this);
  }
  stop() {
    this.stopped = true;
  }
}
class FakeRecorder {
  static isTypeSupported = (mime: string) => mime === 'audio/webm;codecs=opus';
  state: 'inactive' | 'recording' = 'inactive';
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_s: unknown, opts?: { mimeType?: string }) {
    this.mimeType = opts?.mimeType ?? '';
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['abc']) });
    this.onstop?.();
  }
}
class FakeCtx {
  createAnalyser() {
    return {
      fftSize: 256,
      getByteTimeDomainData(buf: Uint8Array) {
        // A square wave of amplitude `level` around 128 gives an RMS of `level`.
        for (let i = 0; i < buf.length; i += 1) buf[i] = 128 + (i % 2 ? 1 : -1) * Math.round(level * 128);
      },
    };
  }
  createMediaStreamSource() {
    return { connect: () => undefined };
  }
  close() {
    return Promise.resolve();
  }
}

type Mic = ReturnType<typeof useRadioMic>;
let mic: Mic;
const recorded: Array<{ size: number; duration: number; mime: string }> = [];
let silences = 0;
function Harness() {
  mic = useRadioMic({
    onRecorded: (a, d, m) => recorded.push({ size: a.size, duration: d, mime: m }),
    onSilence: () => (silences += 1),
  });
  return <span data-testid="state">{mic.state}</span>;
}

let container: HTMLDivElement;
let root: Root;
const state = () => container.querySelector('[data-testid="state"]')?.textContent;
const getUserMedia = vi.fn();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  level = 0;
  tracks.length = 0;
  recorded.length = 0;
  silences = 0;
  getUserMedia.mockReset();
  getUserMedia.mockImplementation(async () => {
    const t = new FakeTrack();
    return { getTracks: () => [t] };
  });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('AudioContext', FakeCtx);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Harness />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const tick = async (ms: number) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};

describe('useRadioMic, Hold to record', () => {
  it('held: a pause does not end it; the release sends', async () => {
    await act(async () => mic.holdStart());
    await act(async () => {
      await mic.open();
    });
    level = 0.2;
    await tick(500);
    level = 0;
    await tick(SILENCE_AFTER_SPEECH_MS + 1000);
    expect(recorded).toEqual([]);
    expect(state()).toBe('recording');
    let r: string | undefined;
    await act(async () => {
      r = mic.holdEnd();
    });
    expect(r).toBe('sent');
    expect(recorded).toHaveLength(1);
  });

  it(`released under ${MIN_HOLD_MS} ms ⇒ dropped, nothing sent, microphone released`, async () => {
    await act(async () => mic.holdStart());
    await act(async () => {
      await mic.open();
    });
    await tick(MIN_HOLD_MS - 200);
    let r: string | undefined;
    await act(async () => {
      r = mic.holdEnd();
    });
    expect(r).toBe('dropped');
    expect(recorded).toEqual([]);
    expect(state()).toBe('idle');
    expect(tracks.every((t) => t.stopped)).toBe(true);
  });

  it('released before the microphone opened ⇒ it is closed the moment it opens, nothing sent', async () => {
    let grant!: () => void;
    getUserMedia.mockImplementationOnce(
      () =>
        new Promise((res) => {
          grant = () => {
            const t = new FakeTrack();
            res({ getTracks: () => [t] });
          };
        })
    );
    await act(async () => mic.holdStart());
    let opened!: Promise<unknown>;
    await act(async () => {
      opened = mic.open();
    });
    let r: string | undefined;
    await act(async () => {
      r = mic.holdEnd();
    });
    expect(r).toBe('dropped');
    await act(async () => {
      grant();
      await opened;
    });
    await tick(3000);
    expect(recorded).toEqual([]);
    expect(state()).toBe('idle');
    expect(tracks.every((t) => t.stopped)).toBe(true);
  });

  // The listen window (the microphone already open, waiting for a choice): the player's press does holdStart, then
  // its tap (`record()`). It must not be taken for the window running out, nor for a pause.
  it('listen window, held: neither the window running out nor a pause ends it; the release sends', async () => {
    await act(async () => {
      await mic.open({ windowMs: 3000 });
    });
    expect(state()).toBe('window');
    await act(async () => {
      mic.holdStart();
      mic.record();
    });
    expect(state()).toBe('recording');
    await tick(3000 + SILENCE_AFTER_SPEECH_MS + 1000);
    expect(recorded).toEqual([]);
    expect(silences).toBe(0);
    let r: string | undefined;
    await act(async () => {
      r = mic.holdEnd();
    });
    expect(r).toBe('sent');
    expect(recorded).toHaveLength(1);
  });

  it(`listen window, released under ${MIN_HOLD_MS} ms ⇒ dropped, nothing sent`, async () => {
    await act(async () => {
      await mic.open({ windowMs: 3000 });
    });
    await act(async () => {
      mic.holdStart();
      mic.record();
    });
    await tick(MIN_HOLD_MS - 200);
    let r: string | undefined;
    await act(async () => {
      r = mic.holdEnd();
    });
    expect(r).toBe('dropped');
    expect(recorded).toEqual([]);
    expect(state()).toBe('idle');
  });

  it('tap mode is unchanged: without holdStart the pause still ends it', async () => {
    await act(async () => {
      await mic.open();
    });
    level = 0.2;
    await tick(500);
    level = 0;
    await tick(SILENCE_AFTER_SPEECH_MS + 300);
    expect(recorded).toHaveLength(1);
  });
});
