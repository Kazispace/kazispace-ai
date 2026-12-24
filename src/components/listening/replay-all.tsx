'use client';

/**
 * "Play my practice in a row" on History (KAZI-1737; kazispace-ui easy-listening.md, "History" 2): plays
 * the practice the user has done and that is still available, in the list's order, once each, with no
 * questions. The list is fixed when playback starts. While it plays the player shows "2 of 9"; leaving the
 * page stops it.
 *
 * Each practice is one listening session for the AI label: where the label applies (every AI-made item, an
 * AI-read dictation included, by `ai_generated`; not an older dictation cut from a recording), the Morse "AI"
 * plays before it. Pause during the Morse pauses the Morse and Play resumes
 * it; the practice starts only when the Morse has ended, so it is never skipped.
 *
 * Events, as on the practice page (Data, `POST events`): `replay` when a practice starts; `progress` every
 * 15 seconds of playing, on pause, at the end and when the page closes (minutes listened count `progress`
 * only); `finished` at the end. The AI sound is not counted.
 *
 * A practice that is gone (`409 fl_item_not_found`, or no audio) is skipped. A 14-to-17 pause
 * (`403 fl_rest_time` / `fl_daily_time_used`) stops playback and shows the answer's message; any other
 * failure stops with the region error.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pause, Play } from 'lucide-react';

import { RegionError } from '@/components/listening/listening-screen';
import { PROGRESS_EVERY_MS } from '@/components/listening/use-listening-audio';
import { FL_CODE_ITEM_NOT_FOUND, funListeningPauseOf, getFunListeningItem, postFunListeningEvent } from '@/lib/fun-listening/api';
import { AIGC_MORSE_URL } from '@/lib/radio/aigc-morse';
import type { FunListeningEventKind, FunListeningKind } from '@/types/fun-listening';

export interface ReplayEntry {
  itemId: string;
  band: string | null;
  kind: FunListeningKind | null;
}

type Now = { index: number; band: string | null; kind: FunListeningKind | null; ai: boolean } | null;
type Stopped = { kind: 'error' } | { kind: 'paused'; message: string | null } | null;

export function ReplayAll({ entries, labelled }: { entries: ReplayEntry[]; labelled: boolean }) {
  const t = useTranslations('listening');
  const audio = useRef<HTMLAudioElement | null>(null);
  const morse = useRef<HTMLAudioElement | null>(null);
  const [now, setNow] = useState<Now>(null);
  const [playing, setPlaying] = useState(false);
  const [inMorse, setInMorse] = useState(false);
  const [stopped, setStopped] = useState<Stopped>(null);
  const run = useRef(0);
  const nowRef = useRef<Now>(null);
  nowRef.current = now;
  /** The list as it was when playback started. */
  const queue = useRef<ReplayEntry[]>([]);
  const lastTick = useRef<number | null>(null);
  const sinceProgress = useRef(0);

  const send = useCallback((kind: FunListeningEventKind) => {
    const current = nowRef.current;
    if (!current) return;
    const position = Math.round((audio.current?.currentTime ?? 0) * 1000);
    void Promise.resolve(
      postFunListeningEvent({ item_id: queue.current[current.index].itemId, band: current.band, kind, position_ms: position })
    ).then((res) => {
      if (res && funListeningPauseOf(res)) {
        run.current += 1;
        audio.current?.pause();
        morse.current?.pause();
        setPlaying(false);
        setInMorse(false);
        setNow(null);
        setStopped({ kind: 'paused', message: res.error ?? null });
      }
    });
  }, []);

  const stop = useCallback(() => {
    run.current += 1;
    if (audio.current && !audio.current.paused) send('progress');
    audio.current?.pause();
    morse.current?.pause();
    setPlaying(false);
    setInMorse(false);
    setNow(null);
  }, [send]);

  /** The practice's own audio, after the Morse where there is one. */
  const startMain = useCallback(
    (token: number) => {
      const el = audio.current;
      if (!el || token !== run.current) return;
      setInMorse(false);
      lastTick.current = null;
      void el.play().then(
        () => {
          setPlaying(true);
          send('replay');
        },
        () => setPlaying(false)
      );
    },
    [send]
  );

  const start = useCallback(
    async (index: number) => {
      const token = ++run.current;
      const list = queue.current;
      for (let i = index; i < list.length; i += 1) {
        const entry = list[i];
        const res = await getFunListeningItem(entry.itemId, entry.band);
        if (token !== run.current) return;
        if (!res.success || !res.data) {
          if (res.errorCode === FL_CODE_ITEM_NOT_FOUND) continue; // gone since: skip it
          setNow(null);
          setPlaying(false);
          setStopped(funListeningPauseOf(res) ? { kind: 'paused', message: res.error ?? null } : { kind: 'error' });
          return;
        }
        const url = res.data.audio_url;
        if (!url) continue;
        const kind = res.data.kind ?? entry.kind;
        const next: NonNullable<Now> = {
          index: i,
          band: kind === 'dictation' ? null : res.data.band_served ?? entry.band,
          kind,
          // By `ai_generated`, not by kind: an AI-read dictation is labelled too (#1414 review).
          ai: res.data.ai_generated ?? kind !== 'dictation',
        };
        setNow(next);
        nowRef.current = next;
        const el = audio.current ?? new Audio();
        audio.current = el;
        el.src = url;
        el.ontimeupdate = () => {
          const at = el.currentTime * 1000;
          if (lastTick.current != null) {
            const step = at - lastTick.current;
            if (step > 0 && step < 2000) {
              sinceProgress.current += step;
              if (sinceProgress.current >= PROGRESS_EVERY_MS * el.playbackRate) {
                sinceProgress.current = 0;
                send('progress');
              }
            }
          }
          lastTick.current = at;
        };
        // A failed or expired audio link must not leave the player stuck (#397 review P2-2): stop with the region
        // error, whose Retry starts again.
        el.onerror = () => {
          if (token !== run.current) return;
          stop();
          setStopped({ kind: 'error' });
        };
        el.onended = () => {
          if (token !== run.current) return;
          lastTick.current = null;
          sinceProgress.current = 0;
          send('progress');
          send('finished');
          void start(i + 1);
        };
        if (labelled && next.ai) {
          const m = morse.current ?? new Audio(AIGC_MORSE_URL);
          morse.current = m;
          m.currentTime = 0;
          m.onended = () => startMain(token);
          m.onerror = () => startMain(token);
          setInMorse(true);
          setPlaying(true);
          // A Pause before the Morse loads rejects play() with AbortError: that is the user pausing the Morse, not
          // the Morse finishing, so the practice must not start (#397 review P2-1). Play resumes the Morse.
          void m.play().catch((e: unknown) => {
            if (token !== run.current) return;
            if ((e as { name?: string } | null)?.name === 'AbortError') setPlaying(false);
            else startMain(token);
          });
        } else {
          startMain(token);
        }
        return;
      }
      if (token === run.current) stop();
    },
    [labelled, send, startMain, stop]
  );

  // Leaving the page stops it, with one more `progress`.
  useEffect(() => {
    const onHide = () => {
      if (audio.current && !audio.current.paused) send('progress');
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      run.current += 1;
      if (audio.current && !audio.current.paused) send('progress');
      audio.current?.pause();
      morse.current?.pause();
    };
  }, [send]);

  const toggle = () => {
    if (inMorse && morse.current) {
      // The Morse is under way: Pause and Play act on it; the practice follows when it ends.
      if (playing) {
        morse.current.pause();
        setPlaying(false);
      } else {
        void morse.current.play().then(() => setPlaying(true), () => setPlaying(false));
      }
      return;
    }
    const el = audio.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      lastTick.current = null;
      send('progress');
    } else {
      void el.play().then(() => setPlaying(true), () => setPlaying(false));
    }
  };

  const begin = () => {
    queue.current = entries;
    setStopped(null);
    void start(0);
  };

  if (now == null) {
    return (
      <div className="flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={begin}
          data-testid="listening-replay-all"
          className="flex min-h-11 items-center gap-2 rounded-lg border border-radio-muted px-4 text-sm font-medium text-radio-text"
        >
          <Play className="h-4 w-4" aria-hidden />
          {t('history.replayAll')}
        </button>
        {stopped?.kind === 'paused' ? (
          <p className="text-sm text-radio-secondary" role="status" data-testid="listening-replay-paused">
            {stopped.message}
          </p>
        ) : null}
        {stopped?.kind === 'error' ? (
          <div className="-mx-4 -my-6">
            <RegionError testId="listening-replay-error" onRetry={begin} />
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-xl bg-radio-surface px-4 py-3" data-testid="listening-replay-player">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? t('player.pause') : t('player.play')}
        data-testid="listening-replay-toggle"
        className="flex h-11 w-11 items-center justify-center rounded-full bg-radio-surface-raised text-radio-text"
      >
        {playing ? <Pause className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-radio-text" data-testid="listening-replay-progress">
          {t('history.replayProgress', { current: now.index + 1, total: queue.current.length })}
        </p>
        {/* An older dictation cut from a recording is not AI: no label while it plays. */}
        {labelled && now.ai ? (
          <p className="text-xs text-radio-muted" data-testid="listening-replay-aigc">
            {t('player.aigcLabel')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
