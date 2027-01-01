'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { reportedPieceMs } from '@/lib/radio/live-recording';
import { LEVEL_SAMPLE_MS, SPEECH_LEVEL, micErrorKind, pickRecordingMime } from '@/lib/radio/voice';
import { handsFreeLastPiece, handsFreeStep } from '@/lib/scenario/hands-free';
import type { LiveMicOpen, LiveMicState } from '@/hooks/use-live-mic';
import type { ScenarioLimits } from '@/types/scenario';

interface Listening {
  stream: MediaStream;
  mime: string;
  ctx: AudioContext;
  analyser: AnalyserNode;
  timer: ReturnType<typeof setInterval>;
  recorder: MediaRecorder;
  /** The next piece's seq, when the piece being recorded began, and whether speech was heard in it. */
  seq: number;
  pieceStart: number;
  spoke: boolean;
  quietSince: number | null;
  /** The length of the pieces already delivered. */
  sentMs: number;
  ending: boolean;
}

/** How often, after a stop, the recorder is checked for a piece it handed over without reporting the stop. */
export const HANDS_FREE_STOP_WAIT_MS = 500;
/** With no audio handed over at all, the last piece is sent empty after this long, so the turn still ends. */
export const HANDS_FREE_STOP_GIVE_UP_MS = 3000;

const pieceData = new WeakMap<MediaRecorder, Blob[]>();

/** Exported for its test. */
export function startPiece(recorder: MediaRecorder): void {
  const parts: Blob[] = [];
  pieceData.set(recorder, parts);
  recorder.ondataavailable = (e: BlobEvent) => {
    if (e.data && e.data.size > 0) parts.push(e.data);
  };
  recorder.start();
}

/** Exported for its test. */
export function stopPiece(recorder: MediaRecorder, mime: string, deliver: ((blob: Blob) => void) | null): void {
  const whole = () => new Blob(pieceData.get(recorder) ?? [], { type: mime || 'audio/webm' });
  if (!deliver) {
    recorder.ondataavailable = null;
    recorder.onstop = null;
    if (recorder.state !== 'inactive') recorder.stop();
    return;
  }
  if (recorder.state === 'inactive') {
    deliver(whole());
    return;
  }
  // KAZI-1845: a browser that never reports the stop must not leave Done without effect. The audio of a piece
  // arrives in one `dataavailable` just before `onstop`, so the fallback asks for the data first and does not
  // deliver an empty piece while there is still time for it to arrive (#450 R1).
  let delivered = false;
  const once = () => {
    if (delivered) return;
    delivered = true;
    deliver(whole());
  };
  recorder.onstop = once;
  const started = Date.now();
  const fallback = () => {
    if (delivered) return;
    const has = (pieceData.get(recorder) ?? []).length > 0;
    if (has || Date.now() - started >= HANDS_FREE_STOP_GIVE_UP_MS) once();
    else setTimeout(fallback, HANDS_FREE_STOP_WAIT_MS);
  };
  setTimeout(fallback, HANDS_FREE_STOP_WAIT_MS);
  try {
    recorder.requestData();
  } catch {
    // not recording any more, or not supported: `stop` still hands the data over
  }
  try {
    recorder.stop();
  } catch {
    once();
  }
}

/**
 * Scenario English's hands-free microphone (KAZI-1838; kazispace-ui scenario-english.md, Hands-free talk).
 *
 * - `open` starts listening. Nothing is delivered while the user is silent.
 * - Each stretch of speech is delivered whole by `onPiece` once a pause follows it (`handsFreeStep`). A pause
 *   never ends the turn: the server's answer to a piece does, and then the screen calls `stop`.
 * - `done` (the Done button, or no room for another piece) delivers what is being recorded by `onFinal`.
 * - It needs an `AudioContext` to hear speech; without one `open` answers `no_device` and the screen falls back
 *   to the tap microphone.
 */
export function useHandsFreeMic({
  limits,
  onPiece,
  onFinal,
}: {
  limits: ScenarioLimits;
  onPiece: (seq: number, audio: Blob, durationMs: number, mime: string) => void;
  onFinal: (seq: number, audio: Blob, durationMs: number, mime: string) => void;
}) {
  const [state, setState] = useState<LiveMicState>('idle');
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(false);
  const ref = useRef<Listening | null>(null);
  const cb = useRef({ onPiece, onFinal, limits });
  cb.current = { onPiece, onFinal, limits };

  const release = useCallback((r: Listening) => {
    clearInterval(r.timer);
    r.stream.getTracks().forEach((track) => track.stop());
    void r.ctx.close().catch(() => undefined);
    if (ref.current === r) ref.current = null;
    setState('idle');
    setLevel(0);
    setHeard(false);
  }, []);

  const finish = useCallback(
    (r: Listening, now: number) => {
      if (r.ending) return;
      r.ending = true;
      clearInterval(r.timer);
      const seq = r.seq;
      const durationMs = reportedPieceMs(now - r.pieceStart, cb.current.limits);
      stopPiece(r.recorder, r.mime, (blob) => {
        release(r);
        cb.current.onFinal(seq, blob, durationMs, r.mime);
      });
    },
    [release]
  );

  /** A new recorder takes over before the old one stops, so nothing between two pieces is lost. */
  const swap = useCallback((r: Listening, now: number, deliver: boolean) => {
    let next: MediaRecorder;
    try {
      next = r.mime ? new MediaRecorder(r.stream, { mimeType: r.mime }) : new MediaRecorder(r.stream);
    } catch {
      return; // the piece carries on; it is tried again at the next check
    }
    const old = r.recorder;
    const seq = r.seq;
    const durationMs = reportedPieceMs(now - r.pieceStart, cb.current.limits);
    startPiece(next);
    r.recorder = next;
    r.pieceStart = now;
    r.spoke = false;
    r.quietSince = null;
    if (deliver) {
      // `heard` is about the piece being recorded (KAZI-1845: the status line says "checking" after a cut).
      setHeard(false);
      r.seq = seq + 1;
      r.sentMs += durationMs;
      stopPiece(old, r.mime, (blob) => cb.current.onPiece(seq, blob, durationMs, r.mime));
    } else {
      stopPiece(old, r.mime, null);
    }
  }, []);

  const open = useCallback(async (): Promise<LiveMicOpen> => {
    if (ref.current) return 'ok';
    const Ctx =
      typeof window !== 'undefined'
        ? (window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || !Ctx) {
      return 'no_device';
    }
    setState('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setState('idle');
      return micErrorKind(err);
    }
    const mime = pickRecordingMime((m) =>
      typeof MediaRecorder.isTypeSupported === 'function' ? MediaRecorder.isTypeSupported(m) : false
    );
    let recorder: MediaRecorder;
    let ctx: AudioContext;
    let analyser: AnalyserNode;
    try {
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      ctx = new Ctx();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      setState('idle');
      return 'no_device';
    }
    const r: Listening = {
      stream,
      mime: recorder.mimeType || mime,
      ctx,
      analyser,
      timer: 0 as unknown as ReturnType<typeof setInterval>,
      recorder,
      seq: 1,
      pieceStart: Date.now(),
      spoke: false,
      quietSince: null,
      sentMs: 0,
      ending: false,
    };
    startPiece(recorder);
    const buf = new Uint8Array(analyser.fftSize);
    r.timer = setInterval(() => {
      const now = Date.now();
      r.analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i += 1) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      setLevel(rms);
      if (rms > SPEECH_LEVEL) {
        if (!r.spoke) setHeard(true);
        r.spoke = true;
        r.quietSince = null;
      } else if (r.quietSince === null) {
        r.quietSince = now;
      }
      const pieceMs = now - r.pieceStart;
      const step = handsFreeStep({
        spoke: r.spoke,
        pieceMs,
        quietMs: r.quietSince === null ? null : now - r.quietSince,
        limits: cb.current.limits,
      });
      if (step === 'discard') swap(r, now, false);
      else if (step === 'cut') {
        if (handsFreeLastPiece({ seq: r.seq, sentMs: r.sentMs, pieceMs, limits: cb.current.limits })) finish(r, now);
        else swap(r, now, true);
      }
    }, LEVEL_SAMPLE_MS);
    ref.current = r;
    setState('recording');
    return 'ok';
  }, [finish, swap]);

  /** Done: what is being recorded is the last piece. `false` ⇒ nothing was being recorded. */
  const done = useCallback((): boolean => {
    const r = ref.current;
    if (!r || r.ending) return false;
    finish(r, Date.now());
    return true;
  }, [finish]);

  /** The turn was answered, or the user is leaving: the microphone goes off and nothing more is delivered. */
  const stop = useCallback(() => {
    const r = ref.current;
    if (!r || r.ending) return;
    r.ending = true;
    stopPiece(r.recorder, r.mime, null);
    release(r);
  }, [release]);

  /** Whether a piece has been delivered or speech is being recorded: there is something to send. */
  const hasSpeech = useCallback((): boolean => {
    const r = ref.current;
    return !!r && (r.seq > 1 || r.spoke);
  }, []);

  useEffect(
    () => () => {
      const r = ref.current;
      if (!r) return;
      r.ending = true;
      stopPiece(r.recorder, r.mime, null);
      clearInterval(r.timer);
      r.stream.getTracks().forEach((track) => track.stop());
      void r.ctx.close().catch(() => undefined);
      ref.current = null;
    },
    []
  );

  /** Same shape as the tap microphone's: there is no short press to take back here. */
  const cancel = useCallback((): boolean => false, []);

  return { state, level, heard, secondsLeft: null as number | null, open, done, stop, cancel, hasSpeech };
}
