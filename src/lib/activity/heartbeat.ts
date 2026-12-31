import { apiRequest } from '@/lib/api-client';

/**
 * Usage-time heartbeat (KAZI-1836; unified user system §7.6, `POST /api/v1/me/activity/heartbeat`).
 *
 * While a signed-in page is in front of the user it says so; the server counts the time between beats, so the
 * client never sends a duration:
 * - `visible` when the page becomes visible (also when it starts visible);
 * - `tick` every 60 s while it stays visible;
 * - `hidden` when it stops being visible or is closed, sent with `keepalive` so it still goes out then.
 *
 * Nothing is shown and nothing is retried: a lost beat only loses a minute of counted time.
 */

export const HEARTBEAT_PATH = '/api/v1/me/activity/heartbeat';
export const TICK_MS = 60_000;

export type Phase = 'visible' | 'tick' | 'hidden';
export type Surface = 'web' | 'tma';

export type Beat = (phase: Phase, surface: Surface) => void;

export const sendBeat: Beat = (phase, surface) => {
  void apiRequest<unknown>(HEARTBEAT_PATH, {
    method: 'POST',
    body: JSON.stringify({ phase, surface }),
    keepalive: phase === 'hidden',
  }).catch(() => undefined);
};

type Doc = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
type Win = Pick<Window, 'addEventListener' | 'removeEventListener'>;

/**
 * Starts beating for one signed-in user; returns the stop function. `stop` sends nothing: it runs when the
 * user signs out, and the next user starts with their own `visible`.
 */
export function startHeartbeat(surface: Surface, deps: { beat?: Beat; doc?: Doc; win?: Win } = {}): () => void {
  const beat = deps.beat ?? sendBeat;
  const doc = deps.doc ?? document;
  const win = deps.win ?? window;
  let timer: ReturnType<typeof setInterval> | null = null;
  let last: Phase | null = null;

  const send = (phase: Phase) => {
    last = phase;
    beat(phase, surface);
  };
  const stopTicking = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const shown = () => {
    stopTicking();
    send('visible');
    timer = setInterval(() => send('tick'), TICK_MS);
  };
  const gone = () => {
    stopTicking();
    // `visibilitychange` and `pagehide` can both fire as a tab closes: one `hidden` is enough.
    if (last !== null && last !== 'hidden') send('hidden');
  };
  const onVisibility = () => (doc.visibilityState === 'visible' ? shown() : gone());

  if (doc.visibilityState === 'visible') shown();
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('pagehide', gone);
  return () => {
    stopTicking();
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('pagehide', gone);
  };
}
