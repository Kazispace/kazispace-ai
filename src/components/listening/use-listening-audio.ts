'use client';

/**
 * One practice's audio (KAZI-1737; kazispace-ui easy-listening.md, "Practice page" 3, "AI label", Data
 * `POST events`): play and pause, seek, back 5 seconds, speed, playing one stretch (a caption, "Replay this
 * line"), how much has been heard (Check answers waits for half), and the listening events.
 *
 * Where the AI label applies, the Morse code for "AI" plays once at the start of each listening session,
 * before the audio and at normal speed. A session is the first play after opening the page; pausing,
 * seeking, changing speed and checking answers are not new sessions. The Morse is not counted anywhere.
 * Pause during the Morse pauses it, and Play resumes it; it cannot be skipped.
 *
 * One audio element for the page. A new `src` from the page (the practice asked for again) is taken only
 * while the audio is not playing, so asking again never stops playback. Audio links are signed and expire:
 * when the audio fails, the practice is asked for again once (`refresh`) and playback carries on from the
 * same position and speed; a second failure is `failed` (the page shows the audio error).
 *
 * A refused event with `403 fl_rest_time` or `fl_daily_time_used` (ages 14 to 17) pauses the audio, and its
 * message is `refusal` for the page to show where the player is.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { funListeningPauseOf, postFunListeningEvent } from '@/lib/fun-listening/api';
import type { FunListeningEventKind } from '@/types/fun-listening';

/** `progress` every 15 seconds while playing, and on pause. */
export const PROGRESS_EVERY_MS = 15_000;

export interface ListeningAudio {
  playing: boolean;
  /** True while the Morse "AI" is under way before the audio (playing or paused). */
  prerolling: boolean;
  positionMs: number;
  durationMs: number;
  speed: number;
  /** At least half of the audio has been played on this page. */
  heardHalf: boolean;
  /** The audio could not be played, even after asking for the practice again. */
  failed: boolean;
  /** A 14-to-17 pause's message from a refused event, or null. */
  refusal: string | null;
  play: () => void;
  pause: () => void;
  seek: (ms: number) => void;
  back5: () => void;
  setSpeed: (rate: number) => void;
  /** Plays from `startMs` and stops at `endMs` (a caption tapped stops nowhere: pass null). */
  playRange: (startMs: number, endMs: number | null) => void;
  /** True while a `playRange` with an end is under way (one sentence), false for plain playback. */
  rangePlaying: boolean;
}

export function useListeningAudio({
  src,
  itemId,
  band,
  preroll,
  durationHintMs,
  refresh,
  initialSpeed = 1,
}: {
  src: string | null;
  itemId: string;
  band: string | null;
  /** The Morse URL where the AI label applies; null for a dictation or where it does not. */
  preroll: string | null;
  /** `duration_ms` from the server, until the audio knows its own. */
  durationHintMs: number;
  /** Asks for the practice again and gives its new `audio_url`, or null. */
  refresh?: () => Promise<string | null>;
  /** The speed the page opens at (a dictation: 0.75×); not sent as a change. */
  initialSpeed?: number;
}): ListeningAudio {
  const audio = useRef<HTMLAudioElement | null>(null);
  const morse = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [prerolling, setPrerolling] = useState(false);
  // Read inside element handlers, which keep their first closure.
  const prerollingRef = useRef(false);
  prerollingRef.current = prerolling;
  const [morsePlaying, setMorsePlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(durationHintMs);
  const [speed, setSpeedState] = useState(initialSpeed);
  const [playedMs, setPlayedMs] = useState(0);
  const [failed, setFailed] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const sessionStarted = useRef(false);
  const stopAt = useRef<number | null>(null);
  const [rangePlaying, setRangePlaying] = useState(false);
  const lastTick = useRef<number | null>(null);
  const sinceProgress = useRef(0);
  const speedRef = useRef(initialSpeed);
  /** The user wants the audio playing (Play pressed, not paused since). */
  const wanted = useRef(false);
  const refreshing = useRef(false);
  const refreshedOnce = useRef(false);
  const latestSrc = useRef(src);
  latestSrc.current = src;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const ctx = useRef({ itemId, band });
  ctx.current = { itemId, band };

  const stopForRefusal = useCallback((message: string | null) => {
    wanted.current = false;
    stopAt.current = null;
    setRangePlaying(false);
    morse.current?.pause();
    setMorsePlaying(false);
    audio.current?.pause();
    setRefusal(message);
  }, []);

  const send = useCallback(
    (kind: FunListeningEventKind, extra: { speed?: number } = {}) => {
      const el = audio.current;
      const position = el ? Math.round(el.currentTime * 1000) : 0;
      void Promise.resolve(
        postFunListeningEvent({ item_id: ctx.current.itemId, band: ctx.current.band, kind, position_ms: position, ...extra })
      ).then(
        (res) => {
          if (res && funListeningPauseOf(res)) stopForRefusal(res.error ?? null);
        }
      );
    },
    [stopForRefusal]
  );

  /** Points the element at `url` and carries on from the same position and speed. */
  const swapSource = useCallback((el: HTMLAudioElement, url: string, resume: boolean) => {
    const at = el.currentTime;
    el.src = url;
    const restore = () => {
      el.removeEventListener('loadedmetadata', restore);
      try {
        el.currentTime = at;
      } catch {
        /* not seekable yet: starts from the top */
      }
      el.playbackRate = speedRef.current;
      if (resume) void el.play()?.catch(() => setPlaying(false));
    };
    el.addEventListener('loadedmetadata', restore);
    el.playbackRate = speedRef.current;
    el.load?.();
  }, []);

  const hasSrc = src != null;
  useEffect(() => {
    if (!hasSrc || !latestSrc.current) return;
    const el = new Audio(latestSrc.current);
    el.preload = 'metadata';
    audio.current = el;
    const onTime = () => {
      const now = el.currentTime * 1000;
      setPositionMs(now);
      // Time actually played: small forward steps only (a seek is not listening).
      if (lastTick.current != null) {
        const step = now - lastTick.current;
        if (step > 0 && step < 2000) {
          setPlayedMs((p) => p + step);
          sinceProgress.current += step;
          if (sinceProgress.current >= PROGRESS_EVERY_MS * el.playbackRate) {
            sinceProgress.current = 0;
            send('progress');
          }
        }
      }
      lastTick.current = now;
      // `rangePlaying` is cleared on the `pause` event, not here: until that event `playing` is still true,
      // and a render with playing && !rangePlaying would read as plain playback just past the sentence's end
      // (#404 re-review: the highlight could jump to the next sentence when sentences touch).
      if (stopAt.current != null && now >= stopAt.current) {
        stopAt.current = null;
        el.pause();
      }
    };
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDurationMs(el.duration * 1000);
    };
    const onPlay = () => {
      setPlaying(true);
      setFailed(false);
    };
    const onPause = () => {
      setPlaying(false);
      setRangePlaying(false);
      lastTick.current = null;
      send('progress');
    };
    const onEnded = () => {
      setPlaying(false);
      stopAt.current = null;
      setRangePlaying(false);
      wanted.current = false;
      lastTick.current = null;
      send('finished');
    };
    const onLoaded = () => {
      // A link that loads again may expire again later: that one is asked for again too.
      refreshedOnce.current = false;
    };
    // An expired link (or any failure): ask for the practice once, then carry on; again ⇒ the audio error.
    const onError = () => {
      setPlaying(false);
      if (refreshing.current) return;
      // While the Morse plays, the audio waits for it to end: a new link must not start it.
      const resume = wanted.current && !prerollingRef.current;
      const fresh = latestSrc.current;
      if (fresh && fresh !== el.src && !refreshedOnce.current) {
        refreshedOnce.current = true;
        swapSource(el, fresh, resume);
        return;
      }
      if (refreshedOnce.current || !refreshRef.current) {
        setFailed(true);
        return;
      }
      refreshedOnce.current = true;
      refreshing.current = true;
      void refreshRef.current().then((url) => {
        refreshing.current = false;
        if (audio.current !== el) return;
        if (url) swapSource(el, url, resume);
        else setFailed(true);
      });
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('loadeddata', onLoaded);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);
    // One more `progress` when the page closes.
    const onHide = () => {
      if (!el.paused) send('progress');
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('loadeddata', onLoaded);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('error', onError);
      if (!el.paused) {
        send('progress');
        el.pause();
      }
      morse.current?.pause();
      audio.current = null;
    };
  }, [hasSrc, send, swapSource]);

  // The page asked for the practice again (a result still being finished, a retry): take the new link only
  // while nothing is playing, so playback is never cut off; while playing it is kept for a failure.
  useEffect(() => {
    const el = audio.current;
    if (!el || !src || el.src === src || !el.paused) return;
    swapSource(el, src, false);
    refreshedOnce.current = false;
    setFailed(false);
  }, [src, swapSource]);

  const startMain = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    el.playbackRate = speedRef.current;
    void el.play()?.catch(() => setPlaying(false));
  }, []);

  const play = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    wanted.current = true;
    setRefusal(null);
    // The Morse was paused: Play resumes it, and the audio follows when it ends.
    if (prerolling && morse.current) {
      setMorsePlaying(true);
      void morse.current.play()?.catch(() => {
        setMorsePlaying(false);
      });
      return;
    }
    if (sessionStarted.current) {
      startMain();
      return;
    }
    sessionStarted.current = true;
    send('play');
    if (!preroll) {
      startMain();
      return;
    }
    // The Morse first, at normal speed, not skippable; then the audio.
    const m = morse.current ?? new Audio(preroll);
    morse.current = m;
    m.playbackRate = 1;
    setPrerolling(true);
    setMorsePlaying(true);
    const done = () => {
      m.removeEventListener('ended', done);
      m.removeEventListener('error', done);
      setPrerolling(false);
      setMorsePlaying(false);
      if (wanted.current) startMain();
    };
    m.addEventListener('ended', done);
    m.addEventListener('error', done);
    // A Pause (or a refusal) before the Morse loads rejects this play(): that is not
    // "the Morse ended". The Morse stays pending, and the next Play starts it again.
    void m.play()?.catch(() => {
      if (wanted.current) done();
      else setMorsePlaying(false);
    });
  }, [preroll, prerolling, send, startMain]);

  const pause = useCallback(() => {
    wanted.current = false;
    stopAt.current = null;
    setRangePlaying(false);
    if (prerolling && morse.current) {
      morse.current.pause();
      setMorsePlaying(false);
      return;
    }
    audio.current?.pause();
  }, [prerolling]);

  const seek = useCallback((ms: number) => {
    const el = audio.current;
    if (!el) return;
    lastTick.current = null;
    el.currentTime = Math.max(0, ms / 1000);
    setPositionMs(Math.max(0, ms));
  }, []);

  const back5 = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    seek(el.currentTime * 1000 - 5000);
  }, [seek]);

  const setSpeed = useCallback(
    (rate: number) => {
      speedRef.current = rate;
      setSpeedState(rate);
      if (audio.current) audio.current.playbackRate = rate;
      send('speed_changed', { speed: rate });
    },
    [send]
  );

  const playRange = useCallback(
    (startMs: number, endMs: number | null) => {
      seek(startMs);
      stopAt.current = endMs;
      setRangePlaying(endMs != null);
      if (!prerolling) play();
    },
    [seek, play, prerolling]
  );

  return {
    playing: playing || morsePlaying,
    prerolling,
    positionMs,
    durationMs,
    speed,
    heardHalf: durationMs > 0 && playedMs >= durationMs / 2,
    failed,
    refusal,
    play,
    pause,
    seek,
    back5,
    setSpeed,
    playRange,
    rangePlaying,
  };
}
