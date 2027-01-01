/**
 * KAZI-1845 (#450 R1) — the hands-free microphone's stop: a recorder that never reports its stop must not leave
 * Done without effect, and the fallback must not send an empty piece while the audio can still arrive. A real
 * recorder hands a piece over in one `dataavailable` just before `onstop`; the stand-in keeps that shape.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HANDS_FREE_STOP_GIVE_UP_MS, HANDS_FREE_STOP_WAIT_MS, startPiece, stopPiece } from '@/hooks/use-hands-free-mic';

type Fake = {
  state: string;
  ondataavailable: null | ((e: { data: Blob }) => void);
  onstop: null | (() => void);
  start: () => void;
  stop: () => void;
  requestData: () => void;
};
function recorder(over: Partial<Fake> = {}): Fake {
  const r: Fake = {
    state: 'inactive',
    ondataavailable: null,
    onstop: null,
    start() {
      r.state = 'recording';
    },
    stop() {
      r.state = 'inactive';
    },
    requestData() {},
    ...over,
  };
  return r;
}
const audio = () => new Blob(['speech']);
const run = (r: Fake) => {
  const got: number[] = [];
  startPiece(r as unknown as MediaRecorder);
  stopPiece(r as unknown as MediaRecorder, 'audio/webm', (b) => got.push(b.size));
  return got;
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('KAZI-1845 the stop of a hands-free piece', () => {
  it('a recorder that reports its stop: the piece is delivered once, with its audio', () => {
    const r = recorder();
    r.stop = () => {
      r.state = 'inactive';
      r.ondataavailable?.({ data: audio() });
      r.onstop?.();
    };
    const got = run(r);
    expect(got).toEqual([6]);
    vi.advanceTimersByTime(HANDS_FREE_STOP_GIVE_UP_MS + 1000);
    expect(got).toEqual([6]);
  });

  it('a slow stop: nothing empty is sent at the first check; the audio is delivered when it arrives', () => {
    const r = recorder();
    r.stop = () => {
      r.state = 'inactive';
      setTimeout(() => {
        r.ondataavailable?.({ data: audio() });
        r.onstop?.();
      }, 1200);
    };
    const got = run(r);
    vi.advanceTimersByTime(HANDS_FREE_STOP_WAIT_MS + 10);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(1200);
    expect(got).toEqual([6]);
    vi.advanceTimersByTime(HANDS_FREE_STOP_GIVE_UP_MS);
    expect(got).toEqual([6]);
  });

  it('a recorder that never reports its stop: what it handed over on request is delivered', () => {
    const r = recorder();
    r.requestData = () => r.ondataavailable?.({ data: audio() });
    const got = run(r);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(HANDS_FREE_STOP_WAIT_MS + 10);
    expect(got).toEqual([6]);
  });

  it('no audio at all: the piece is delivered empty only after the give-up time, so the turn still ends', () => {
    const r = recorder({ requestData: () => { throw new Error('unsupported'); } });
    const got = run(r);
    vi.advanceTimersByTime(HANDS_FREE_STOP_GIVE_UP_MS - HANDS_FREE_STOP_WAIT_MS);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(HANDS_FREE_STOP_WAIT_MS * 2);
    expect(got).toEqual([0]);
  });
});
