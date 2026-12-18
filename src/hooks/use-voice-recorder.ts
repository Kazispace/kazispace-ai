import { useCallback, useEffect, useRef, useState } from 'react';

import { micErrorKind, pickRecordingMime } from '@/lib/radio/voice';

/**
 * Why the recorder could not start.
 * - `microphone_denied`: the user or the system refused the microphone.
 * - `recording_unsupported`: the microphone was granted, but this browser could not record (KAZI-1713).
 */
/**
 * KAZI-1713: three different problems, three different words.
 * - `microphone_denied`: the person (or a site setting) refused the microphone.
 * - `microphone_unavailable`: allowed, but there is no microphone or another app holds it.
 * - `recording_unsupported`: this browser cannot record at all (no getUserMedia / MediaRecorder).
 */
export type VoiceRecorderError = 'microphone_denied' | 'microphone_unavailable' | 'recording_unsupported';

const DEVICE_ERRORS = new Set(['NotFoundError', 'NotReadableError', 'OverconstrainedError', 'AbortError']);

function getUserMediaError(err: unknown): VoiceRecorderError {
  if (micErrorKind(err) === 'blocked') return 'microphone_denied';
  const name = (err as { name?: string } | null)?.name;
  return name && DEVICE_ERRORS.has(name) ? 'microphone_unavailable' : 'recording_unsupported';
}

export interface VoiceRecorderState {
  isRecording: boolean;
  duration: number;
  audioLevel: number;
  error: VoiceRecorderError | null;
}

interface UseVoiceRecorderReturn extends VoiceRecorderState {
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<Blob | null>;
  cancelRecording: () => void;
}

export function useVoiceRecorder(): UseVoiceRecorderReturn {
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [error, setError] = useState<VoiceRecorderError | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const resolveRef = useRef<((blob: Blob | null) => void) | null>(null);

  const cleanup = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
    streamRef.current = null;
    analyserRef.current = null;
    chunksRef.current = [];
    timerRef.current = null;
    animFrameRef.current = null;
    setIsRecording(false);
    setDuration(0);
    setAudioLevel(0);
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const monitorAudioLevel = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.fftSize);
    const tick = () => {
      if (!analyserRef.current) return;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      setAudioLevel(Math.sqrt(sum / data.length));
      animFrameRef.current = requestAnimationFrame(tick);
    };
    tick();
  }, []);

  const startRecording = useCallback(async () => {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setError(getUserMediaError(err));
      cleanup();
      return;
    }
    streamRef.current = stream;

    // KAZI-1713: iPad (every browser there is WebKit) records MP4 / AAC, not WebM. Pick what this browser can record,
    // the same order as the radio and the live mic; nothing listed ⇒ let the browser choose.
    const supported = (m: string) =>
      typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
        ? MediaRecorder.isTypeSupported(m)
        : false;
    const chosen = pickRecordingMime(supported);
    let recorder: MediaRecorder;
    try {
      recorder = chosen ? new MediaRecorder(stream, { mimeType: chosen }) : new MediaRecorder(stream);
    } catch {
      setError('recording_unsupported');
      cleanup();
      return;
    }

    chunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      // The real type names the upload (`voice.m4a` on iPad); the server reads the format from it.
      const type = recorder.mimeType || chosen || chunksRef.current[0]?.type || '';
      const blob =
        chunksRef.current.length > 0
          ? new Blob(chunksRef.current, type ? { type } : undefined)
          : null;
      resolveRef.current?.(blob);
      resolveRef.current = null;
    };
    mediaRecorderRef.current = recorder;
    try {
      recorder.start(100);
    } catch {
      setError('recording_unsupported');
      cleanup();
      return;
    }

    setIsRecording(true);
    setDuration(0);
    const startTime = Date.now();
    timerRef.current = setInterval(() => {
      setDuration(Math.floor((Date.now() - startTime) / 1000));
    }, 200);

    // The level meter is decoration: if this browser cannot build it, record anyway (KAZI-1713).
    try {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        const audioCtx = new Ctx();
        audioCtxRef.current = audioCtx;
        // iOS starts a context made outside the tap (we are past an await) as `suspended`: the meter would sit at 0.
        if (audioCtx.state === 'suspended') void audioCtx.resume?.()?.catch(() => undefined);
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyserRef.current = analyser;
        monitorAudioLevel();
      }
    } catch {
      analyserRef.current = null;
    }
  }, [cleanup, monitorAudioLevel]);

  const stopRecording = useCallback(async (): Promise<Blob | null> => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cleanup();
      return null;
    }
    return new Promise<Blob | null>((resolve) => {
      resolveRef.current = resolve;
      recorder.stop();
    }).finally(() => cleanup());
  }, [cleanup]);

  const cancelRecording = useCallback(() => {
    resolveRef.current = null;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    cleanup();
  }, [cleanup]);

  return {
    isRecording,
    duration,
    audioLevel,
    error,
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
