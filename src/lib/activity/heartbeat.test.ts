import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startHeartbeat, TICK_MS, type Phase } from './heartbeat';

/** A page whose visibility the test drives; listeners are kept so the test can see they are removed. */
function fakePage(initial: 'visible' | 'hidden') {
  const docListeners = new Map<string, () => void>();
  const winListeners = new Map<string, () => void>();
  const doc = {
    visibilityState: initial as DocumentVisibilityState,
    addEventListener: (type: string, fn: () => void) => docListeners.set(type, fn),
    removeEventListener: (type: string) => docListeners.delete(type),
  };
  const win = {
    addEventListener: (type: string, fn: () => void) => winListeners.set(type, fn),
    removeEventListener: (type: string) => winListeners.delete(type),
  };
  const setVisibility = (state: 'visible' | 'hidden') => {
    doc.visibilityState = state;
    docListeners.get('visibilitychange')?.();
  };
  return { doc: doc as never, win: win as never, setVisibility, docListeners, winListeners,
    pagehide: () => winListeners.get('pagehide')?.() };
}

describe('usage-time heartbeat (KAZI-1836)', () => {
  let beats: Array<[Phase, string]>;
  const beat = (phase: Phase, surface: string) => beats.push([phase, surface]);

  beforeEach(() => {
    beats = [];
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('ticks every 60 s, as unified user system §7.6 says', () => {
    expect(TICK_MS).toBe(60_000);
  });

  it('says visible at once, then ticks every 60 s while the page is in front', () => {
    const page = fakePage('visible');
    startHeartbeat('web', { beat, doc: page.doc, win: page.win });
    expect(beats).toEqual([['visible', 'web']]);
    vi.advanceTimersByTime(TICK_MS * 3);
    expect(beats.map(([p]) => p)).toEqual(['visible', 'tick', 'tick', 'tick']);
  });

  it('says hidden when the page goes to the background, stops ticking, and starts over when it comes back', () => {
    const page = fakePage('visible');
    startHeartbeat('web', { beat, doc: page.doc, win: page.win });
    vi.advanceTimersByTime(TICK_MS);
    page.setVisibility('hidden');
    vi.advanceTimersByTime(TICK_MS * 5);
    expect(beats.map(([p]) => p)).toEqual(['visible', 'tick', 'hidden']);
    page.setVisibility('visible');
    vi.advanceTimersByTime(TICK_MS);
    expect(beats.map(([p]) => p)).toEqual(['visible', 'tick', 'hidden', 'visible', 'tick']);
  });

  it('a page that opens in the background says nothing until it is shown', () => {
    const page = fakePage('hidden');
    startHeartbeat('web', { beat, doc: page.doc, win: page.win });
    vi.advanceTimersByTime(TICK_MS * 2);
    page.pagehide();
    expect(beats).toEqual([]);
    page.setVisibility('visible');
    expect(beats).toEqual([['visible', 'web']]);
  });

  it('closing the tab sends one hidden, even when visibilitychange and pagehide both fire', () => {
    const page = fakePage('visible');
    startHeartbeat('web', { beat, doc: page.doc, win: page.win });
    page.setVisibility('hidden');
    page.pagehide();
    expect(beats.map(([p]) => p)).toEqual(['visible', 'hidden']);
  });

  it('pagehide alone (no visibilitychange) still sends one hidden', () => {
    const page = fakePage('visible');
    startHeartbeat('web', { beat, doc: page.doc, win: page.win });
    page.pagehide();
    page.pagehide();
    expect(beats.map(([p]) => p)).toEqual(['visible', 'hidden']);
  });

  it('the Telegram Mini App reports itself as tma', () => {
    const page = fakePage('visible');
    startHeartbeat('tma', { beat, doc: page.doc, win: page.win });
    expect(beats).toEqual([['visible', 'tma']]);
  });

  it('stopping (sign-out) sends nothing, stops ticking and removes its listeners', () => {
    const page = fakePage('visible');
    const stop = startHeartbeat('web', { beat, doc: page.doc, win: page.win });
    stop();
    vi.advanceTimersByTime(TICK_MS * 3);
    expect(beats).toEqual([['visible', 'web']]);
    expect(page.docListeners.size + page.winListeners.size).toBe(0);
  });
});

describe('sendBeat', () => {
  it('posts phase and surface only, with keepalive on hidden', async () => {
    vi.resetModules();
    const apiRequest = vi.fn(() => Promise.resolve({ success: true }));
    vi.doMock('@/lib/api-client', () => ({ apiRequest }));
    const { sendBeat, HEARTBEAT_PATH } = await import('./heartbeat');
    sendBeat('tick', 'web');
    sendBeat('hidden', 'web');
    expect(apiRequest).toHaveBeenNthCalledWith(1, HEARTBEAT_PATH,
      { method: 'POST', body: JSON.stringify({ phase: 'tick', surface: 'web' }), keepalive: false });
    expect(apiRequest).toHaveBeenNthCalledWith(2, HEARTBEAT_PATH,
      { method: 'POST', body: JSON.stringify({ phase: 'hidden', surface: 'web' }), keepalive: true });
    expect(HEARTBEAT_PATH).toBe('/api/v1/me/activity/heartbeat');
    vi.doUnmock('@/lib/api-client');
  });
});
