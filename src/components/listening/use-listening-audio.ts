'use client';

/**
 * One practice's audio (KAZI-1737; kazispace-ui easy-listening.md, "Practice page" 3, "AI label", Data
 * `POST events`): play and pause, seek, back 5 seconds, speed, playing one stretch (a caption, "Replay this
 * line"), how much has been heard (Check answers waits for half), and the listening events.
 *
 * Where the AI label applies, the Morse code for "AI" plays once at the start of each listening session,
 * before the audio and at normal speed. A session is the first play after opening the page; pausing,
 * seeking, changing speed and checking answers are not new sessions. The Morse is not counted anywhere.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { postFunListeningEvent } from '@/lib/fun-listening/api';
import type { FunListeningEventKind } from '@/types/fun-listening';

/** `progress` every 15 seconds while playing, and on pause. */
export const PROGRESS_EVERY_MS = 15_000;

export interface ListeningAudio {
  playing: boolean;
  /** True while the Morse "AI" plays before the audio. */
  prerolling: boolean;
  positionMs: number;
  durationMs: number;
  speed: number;
  /** At least half of the audio has been played on this page. */
  heardHalf: boolean;
  play: () => void;
  pause: () => void;
  seek: (ms: number) => void;
  back5: () => void;
  setSpeed: (rate: number) => void;
  /** Plays from `startMs` and stops at `endMs` (a caption tapped stops nowhere: pass null). */
  playRange: (startMs: number, endMs: number | null) => void;
}

export function useListeningAudio({
  src,
  itemId,
  band,
  preroll,
  durationHintMs,
}: {
  src: string | null;
  itemId: string;
  band: string | null;
  /** The Morse URL where the AI label applies; null for a dictation or where it does not. */
  preroll: string | null;
  /** `duration_ms` from the server, until the audio knows its own. */
  durationHintMs: number;
}): ListeningAudio {
  const audio = useRef<HTMLAudioElement | null>(null);
  const morse = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [prerolling, setPrerolling] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(durationHintMs);
  const [speed, setSpeedState] = useState(1);
  const [playedMs, setPlayedMs] = useState(0);
  const sessionStarted = useRef(false);
  const stopAt = useRef<number | null>(null);
  const lastTick = useRef<number | null>(null);
  const sinceProgress = useRef(0);
  const ctx = useRef({ itemId, band });
  ctx.current = { itemId, band };

  const send = useCallback((kind: FunListeningEventKind, extra: { speed?: number } = {}) => {
    const el = audio.current;
    const position = el ? Math.round(el.currentTime * 1000) : 0;
    void postFunListeningEvent({ item_id: ctx.current.itemId, band: ctx.current.band, kind, position_ms: position, ...extra });
  }, []);

  useEffect(() => {
    if (!src) return;
    const el = new Audio(src);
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
      if (stopAt.current != null && now >= stopAt.current) {
        stopAt.current = null;
        el.pause();
      }
    };
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDurationMs(el.duration * 1000);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => {
      setPlaying(false);
      lastTick.current = null;
      send('progress');
    };
    const onEnded = () => {
      setPlaying(false);
      lastTick.current = null;
      send('finished');
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);
    // One more `progress` when the page closes.
    const onHide = () => {
      if (!el.paused) send('progress');
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
      if (!el.paused) {
        send('progress');
        el.pause();
      }
      morse.current?.pause();
      audio.current = null;
    };
  }, [src, send]);

  const startMain = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    void el.play()?.catch(() => setPlaying(false));
  }, []);

  const play = useCallback(() => {
    const el = audio.current;
    if (!el) return;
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
    const done = () => {
      m.removeEventListener('ended', done);
      m.removeEventListener('error', done);
      setPrerolling(false);
      startMain();
    };
    m.addEventListener('ended', done);
    m.addEventListener('error', done);
    void m.play()?.catch(done);
  }, [preroll, send, startMain]);

  const pause = useCallback(() => {
    stopAt.current = null;
    audio.current?.pause();
  }, []);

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
      if (!prerolling) play();
    },
    [seek, play, prerolling]
  );

  return {
    playing: playing || prerolling,
    prerolling,
    positionMs,
    durationMs,
    speed,
    heardHalf: durationMs > 0 && playedMs >= durationMs / 2,
    play,
    pause,
    seek,
    back5,
    setSpeed,
    playRange,
  };
}
