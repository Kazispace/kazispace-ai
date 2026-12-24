/**
 * @vitest-environment jsdom
 *
 * `rangePlaying` in the audio hook (KAZI-1737, #404 re-review): one sentence playing must still read as one
 * sentence until the audio's `pause` event, or the dictation page takes the render in between for plain
 * playback and moves the highlight past the sentence's end.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/fun-listening/api', () => ({
  postFunListeningEvent: vi.fn(() => Promise.resolve({ success: true })),
  funListeningPauseOf: vi.fn(() => null),
}));

import { useListeningAudio, type ListeningAudio } from '@/components/listening/use-listening-audio';

class FakeAudio extends EventTarget {
  currentTime = 0;
  duration = 10;
  paused = true;
  playbackRate = 1;
  preload = '';
  src: string;
  constructor(src: string) {
    super();
    this.src = src;
    elements.push(this);
  }
  play() {
    this.paused = false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  }
  /** Like a browser: `paused` at once, the `pause` event later (`firePause`). */
  pause() {
    this.paused = true;
  }
  firePause() {
    this.dispatchEvent(new Event('pause'));
  }
  load() {}
}
let elements: FakeAudio[] = [];
let latest: ListeningAudio | null = null;
function Probe() {
  latest = useListeningAudio({ src: 'https://a/x.mp3', itemId: 'd/1', band: null, preroll: null, durationHintMs: 10_000 });
  return null;
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  elements = [];
  latest = null;
  vi.stubGlobal('Audio', FakeAudio);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const tick = (el: FakeAudio, ms: number) =>
  act(async () => {
    el.currentTime = ms / 1000;
    el.dispatchEvent(new Event('timeupdate'));
  });

describe('rangePlaying', () => {
  it('stays true past the stop point until the pause event, then clears', async () => {
    await act(async () => root.render(<Probe />));
    const el = elements[0];
    await act(async () => latest!.playRange(0, 2000));
    expect(latest!.rangePlaying).toBe(true);
    expect(latest!.playing).toBe(true);
    await tick(el, 2050);
    expect(el.paused).toBe(true);
    // The pause event has not come yet: still one sentence, never "plain playback at 2.05 s".
    expect(latest!.playing && !latest!.rangePlaying).toBe(false);
    await act(async () => el.firePause());
    expect(latest!.playing).toBe(false);
    expect(latest!.rangePlaying).toBe(false);
  });

  it('plain playback is never a range, and Pause during a sentence clears it', async () => {
    await act(async () => root.render(<Probe />));
    const el = elements[0];
    await act(async () => latest!.play());
    expect(latest!.rangePlaying).toBe(false);
    await act(async () => latest!.playRange(4000, 6000));
    expect(latest!.rangePlaying).toBe(true);
    await act(async () => latest!.pause());
    expect(latest!.rangePlaying).toBe(false);
    await act(async () => el.firePause());
  });
});
