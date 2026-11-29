/**
 * @vitest-environment jsdom
 *
 * KAZI-1476 — the wait after a sentence (`pauseMs`, a serial script's `pause_ms`).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readingPauseMs,
  sentencePauseMs,
  SENTENCE_PAUSE_MAX_MS,
  useSentencePlayer,
  type PlayableSentence,
  type PlayerSpeed,
} from '@/hooks/use-sentence-player';

class FakeAudio {
  static all: FakeAudio[] = [];
  static nextPlay: () => Promise<void> = () => Promise.resolve();
  src = '';
  playbackRate = 1;
  preservesPitch = false;
  paused = true;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  plays: string[] = [];
  constructor() {
    FakeAudio.all.push(this);
  }
  play() {
    this.paused = false;
    this.plays.push(this.src);
    return FakeAudio.nextPlay();
  }
  pause() {
    this.paused = true;
  }
  end() {
    this.paused = true;
    this.onended?.();
  }
}

let container: HTMLDivElement;
let root: Root;
let api: ReturnType<typeof useSentencePlayer>;
const onDone = vi.fn();

type NextOf = (i: number) => number | undefined;
function Harness({ sentences, speed = 1, nextOf }: { sentences: PlayableSentence[]; speed?: PlayerSpeed; nextOf?: NextOf }) {
  api = useSentencePlayer({ sentences, speed, autoplay: true, onDone, nextOf });
  return null;
}
const render = (sentences: PlayableSentence[], speed: PlayerSpeed = 1, nextOf?: NextOf) =>
  act(() => root.render(<Harness sentences={sentences} speed={speed} nextOf={nextOf} />));
const flush = () => act(async () => {});

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  FakeAudio.all = [];
  FakeAudio.nextPlay = () => Promise.resolve();
  vi.stubGlobal('Audio', FakeAudio);
  container = document.createElement('div');
  root = createRoot(container);
  onDone.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const S = (seq: number, pauseMs?: number | null, audioUrl: string | null = `https://a/${seq}.mp3`): PlayableSentence => ({
  seq,
  text: `sentence ${seq}`,
  audioUrl,
  ...(pauseMs !== undefined ? { pauseMs } : {}),
});

describe('the wait after a sentence', () => {
  it('sentencePauseMs keeps a number to 0 … 2000 and reads anything else as 0', () => {
    expect(SENTENCE_PAUSE_MAX_MS).toBe(2000);
    expect(sentencePauseMs({ pauseMs: 900 })).toBe(900);
    expect(sentencePauseMs({ pauseMs: 0 })).toBe(0);
    expect(sentencePauseMs({ pauseMs: null })).toBe(0);
    expect(sentencePauseMs({})).toBe(0);
    expect(sentencePauseMs({ pauseMs: 5000 })).toBe(2000);
    expect(sentencePauseMs({ pauseMs: -3 })).toBe(0);
    expect(sentencePauseMs({ pauseMs: Number.NaN })).toBe(0);
    expect(sentencePauseMs({ pauseMs: '900' as unknown as number })).toBe(0);
  });

  it('waits pauseMs after the audio ends, the sentence staying current, then plays the next', async () => {
    render([S(1, 900), S(2)]);
    await flush();
    const a = FakeAudio.all[0];
    act(() => a.end());
    await flush();
    expect(a.plays).toEqual(['https://a/1.mp3']);
    expect(api.index).toBe(0);
    expect(api.playing).toBe(true);
    act(() => vi.advanceTimersByTime(899));
    expect(a.plays).toEqual(['https://a/1.mp3']);
    act(() => vi.advanceTimersByTime(1));
    await flush();
    expect(a.plays).toEqual(['https://a/1.mp3', 'https://a/2.mp3']);
    expect(api.index).toBe(1);
  });

  it.each([[undefined], [null], [0]])('pauseMs %s goes straight on, as before', async (ms) => {
    render([S(1, ms as number | null | undefined), S(2)]);
    await flush();
    const a = FakeAudio.all[0];
    act(() => a.end());
    await flush();
    expect(a.plays).toEqual(['https://a/1.mp3', 'https://a/2.mp3']);
  });

  it('the wait is divided by the speed', async () => {
    render([S(1, 900), S(2)], 0.5);
    await flush();
    const a = FakeAudio.all[0];
    act(() => a.end());
    act(() => vi.advanceTimersByTime(1799));
    expect(a.plays.length).toBe(1);
    act(() => vi.advanceTimersByTime(1));
    await flush();
    expect(a.plays.length).toBe(2);
  });

  it('a wait over the bound is kept to 2 s', async () => {
    render([S(1, 60000), S(2)]);
    await flush();
    const a = FakeAudio.all[0];
    act(() => a.end());
    act(() => vi.advanceTimersByTime(2000));
    await flush();
    expect(a.plays.length).toBe(2);
  });

  it('after the last sentence the wait comes before onDone', async () => {
    render([S(1, 500)]);
    await flush();
    act(() => FakeAudio.all[0].end());
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(500));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a sentence with no voice: its reading pause, then the wait', async () => {
    render([S(1, 900, null), S(2)]);
    await flush();
    act(() => vi.advanceTimersByTime(readingPauseMs('sentence 1') + 899));
    expect(api.index).toBe(0);
    act(() => vi.advanceTimersByTime(1));
    await flush();
    expect(api.index).toBe(1);
  });

  it('pause during the wait ends it; play goes on to the next sentence and does not replay this one', async () => {
    render([S(1, 900), S(2)]);
    await flush();
    const a = FakeAudio.all[0];
    act(() => a.end());
    act(() => vi.advanceTimersByTime(300));
    act(() => api.pause());
    expect(api.playing).toBe(false);
    act(() => vi.advanceTimersByTime(5000));
    expect(a.plays).toEqual(['https://a/1.mp3']);
    act(() => api.play());
    await flush();
    expect(a.plays).toEqual(['https://a/1.mp3', 'https://a/2.mp3']);
    expect(api.index).toBe(1);
  });

  it('repeat during the wait replays the sentence, and the wait follows it again', async () => {
    render([S(1, 900), S(2)]);
    await flush();
    const a = FakeAudio.all[0];
    act(() => a.end());
    act(() => vi.advanceTimersByTime(300));
    act(() => api.repeat());
    await flush();
    expect(a.plays).toEqual(['https://a/1.mp3', 'https://a/1.mp3']);
    act(() => vi.advanceTimersByTime(2000));
    expect(a.plays.length).toBe(2); // the old wait is gone
    act(() => a.end());
    act(() => vi.advanceTimersByTime(900));
    await flush();
    expect(a.plays[2]).toBe('https://a/2.mp3');
  });

  it('pause during the wait, then repeat, replays the sentence (not the next one)', async () => {
    render([S(1, 900), S(2)]);
    await flush();
    const a = FakeAudio.all[0];
    act(() => a.end());
    act(() => api.pause());
    act(() => api.repeat());
    await flush();
    expect(a.plays).toEqual(['https://a/1.mp3', 'https://a/1.mp3']);
    // and a later pause / play inside that audio resumes it, it does not skip on
    act(() => api.pause());
    act(() => api.play());
    await flush();
    expect(api.index).toBe(0);
  });

  it('with nextOf: the wait is followed by the sentence nextOf names, also after a pause in the wait', async () => {
    const nextOf: NextOf = (i) => (i === 0 ? 2 : undefined);
    render([S(1, 900), S(2), S(3)], 1, nextOf);
    await flush();
    const a = FakeAudio.all[0];
    act(() => a.end());
    act(() => vi.advanceTimersByTime(900));
    await flush();
    expect(a.plays).toEqual(['https://a/1.mp3', 'https://a/3.mp3']);

    act(() => api.playFrom(0));
    await flush();
    act(() => a.end());
    act(() => api.pause());
    act(() => api.play());
    await flush();
    expect(a.plays[a.plays.length - 1]).toBe('https://a/3.mp3');
    expect(api.index).toBe(2);
  });

  it('pause inside the audio of a sentence that has a wait resumes that audio', async () => {
    render([S(1, 900), S(2)]);
    await flush();
    const a = FakeAudio.all[0];
    act(() => api.pause());
    act(() => api.play());
    await flush();
    expect(api.index).toBe(0);
    expect(a.plays).toEqual(['https://a/1.mp3', 'https://a/1.mp3']); // play() on the same source: a resume
    expect(a.src).toBe('https://a/1.mp3');
  });
});
