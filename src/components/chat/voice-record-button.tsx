'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useVoiceRecorder } from '@/hooks/use-voice-recorder';
import { MAX_VOICE_RECORDING_SECONDS } from '@/lib/voice-input-api';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';

interface VoiceRecordButtonProps {
  onRecordComplete: (audioBlob: Blob) => void;
  disabled?: boolean;
  /** Match denser Doubao card composer controls (~h-7). */
  compact?: boolean;
  /**
   * KAZI-1713: `icon` is the composer mic (a quiet icon among other icons). `labelled` is a filled pill that says
   * "Hold to talk" — for a form whose main answer is the voice (exam speaking questions), where a grey icon read
   * as switched off.
   */
  variant?: 'icon' | 'labelled';
}

/** A press shorter than this is a tap, not a recording: nothing is sent, and the hold hint is shown. */
export const MIN_HOLD_MS = 500;

/** Stop iPad / iOS long-press from selecting text or opening the magnifier on the mic. */
const NO_TOUCH_CALLOUT = { WebkitTouchCallout: 'none' } as React.CSSProperties;

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function WaveformBars({ level }: { level: number }) {
  const bars = 20;
  // Derive heights from level only — no Math.random() in render (avoids flicker on duration re-renders)
  return (
    <div className="flex items-center justify-center gap-[2px] h-10">
      {Array.from({ length: bars }).map((_, i) => {
        const center = bars / 2;
        const dist = Math.abs(i - center) / center;
        const wave = Math.sin(i * 0.9 + level * 12) * 0.15 + 0.85;
        const h = Math.max(4, (1 - dist * 0.5) * level * 40 * wave);
        return (
          <div
            key={i}
            className="w-[3px] rounded-full bg-primary transition-[height] duration-75"
            style={{ height: `${h}px` }}
          />
        );
      })}
    </div>
  );
}

const CANCEL_THRESHOLD_Y = -60;

export function VoiceRecordButton({
  onRecordComplete,
  disabled,
  compact = false,
  variant = 'icon',
}: VoiceRecordButtonProps) {
  const t = useTranslations('spaces');
  const showToast = useUIStore((s) => s.showToast);
  const {
    isRecording,
    duration,
    audioLevel,
    error,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecorder();

  const [isCancelling, setIsCancelling] = useState(false);
  const touchStartY = useRef(0);
  const autoStoppedRef = useRef(false);
  /** Finger / mouse still down. A release before the microphone opened leaves nothing to send. */
  const pressedRef = useRef(false);
  const startedAtRef = useRef(0);

  const showHoldHint = useCallback(() => showToast(t('voiceHoldHint'), 'info'), [showToast, t]);

  const beginPress = useCallback(async () => {
    pressedRef.current = true;
    setIsCancelling(false);
    autoStoppedRef.current = false;
    const started = await startRecording();
    if (!started) return;
    startedAtRef.current = Date.now();
    // KAZI-1713: a tap lets go before the microphone opens (getUserMedia is async). Recording on with no finger
    // down left the "release to send" overlay waiting for a release that had already happened.
    if (!pressedRef.current) {
      cancelRecording();
      showHoldHint();
    }
  }, [startRecording, cancelRecording, showHoldHint]);

  /** Shared by touch and mouse release. `false` ⇒ cancelled (too short or slid away), nothing sent. */
  const endPress = useCallback(
    async (cancelled: boolean) => {
      pressedRef.current = false;
      if (!isRecording) return; // still opening: beginPress cancels it when it lands
      if (cancelled) {
        cancelRecording();
        setIsCancelling(false);
        return;
      }
      if (Date.now() - startedAtRef.current < MIN_HOLD_MS) {
        cancelRecording();
        showHoldHint();
        return;
      }
      const blob = await stopRecording();
      if (blob) onRecordComplete(blob);
      setIsCancelling(false);
    },
    [isRecording, cancelRecording, stopRecording, onRecordComplete, showHoldHint],
  );

  // Cap ordinary chat mic; mock-interview long audio uses a separate recorder.
  useEffect(() => {
    if (!isRecording || duration < MAX_VOICE_RECORDING_SECONDS) return;
    if (autoStoppedRef.current) return;
    autoStoppedRef.current = true;
    void (async () => {
      const blob = await stopRecording();
      showToast(
        t('voiceMaxDurationReached', { seconds: MAX_VOICE_RECORDING_SECONDS }),
        'info',
      );
      if (blob) onRecordComplete(blob);
    })();
  }, [duration, isRecording, stopRecording, onRecordComplete, showToast, t]);

  const handleTouchStart = useCallback(

    (e: React.TouchEvent) => {
      if (disabled) return;
      touchStartY.current = e.touches[0].clientY;
      void beginPress();
    },
    [disabled, beginPress]
  );

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    const dy = e.touches[0].clientY - touchStartY.current;
    setIsCancelling(dy < CANCEL_THRESHOLD_Y);
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      // Stop the compatibility mousedown iOS fires after a touch, which would open the microphone again.
      e.preventDefault();
      void endPress(isCancelling);
    },
    [endPress, isCancelling],
  );

  const handleMouseDown = useCallback(() => {
    if (disabled) return;
    void beginPress();
  }, [disabled, beginPress]);

  const handleMouseUp = useCallback(() => void endPress(false), [endPress]);

  // The pressed button is swapped for the overlay once recording starts, so a mouse released anywhere but on the
  // overlay was lost and the clip ran to the cap (KAZI-1713 executor, 18362). Catch the release on the window.
  useEffect(() => {
    if (!isRecording) return;
    const onUp = () => {
      if (pressedRef.current) void endPress(false);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [isRecording, endPress]);

  if (error) {
    // KAZI-1713: refused, no / busy microphone, and "this browser cannot record" are different problems; say which one.
    const label = t(
      error === 'microphone_denied'
        ? 'voiceMicDenied'
        : error === 'microphone_unavailable'
          ? 'voiceMicUnavailable'
          : 'voiceRecordingUnsupported',
    );
    if (variant === 'labelled') {
      // A touch screen has no hover, so a `title` is never seen: say it on the button itself.
      return (
        <button
          type="button"
          disabled
          className="inline-flex min-h-10 items-center gap-2 rounded-full bg-red-50 px-4 py-2 text-left text-sm text-red-600"
          aria-label={label}
          data-error={error}
        >
          <Mic className="h-4 w-4 shrink-0" aria-hidden />
          <span>{label}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        disabled
        className={cn(
          'shrink-0 rounded-full bg-red-50 text-red-400',
          compact ? 'h-7 w-7' : 'h-8 w-8'
        )}
        aria-label={label}
        title={label}
        data-error={error}
      >
        <Mic className="mx-auto h-4 w-4" />
      </button>
    );
  }

  // KAZI-1713: the overlay is drawn *over* the pressed button, never in place of it. Touch events keep going to the
  // element the finger went down on; when React removed that button, touchmove (slide to cancel) and touchend
  // (release to send) went to a detached node and were lost: the release only got through as a compatibility mouse
  // event, which a browser need not send.
  const overlay = isRecording ? (
    <div
      className={cn(
        'absolute inset-x-0 bottom-0 z-50 flex flex-col items-center gap-3 rounded-t-2xl px-6 pb-6 pt-4 transition-colors',
        isCancelling ? 'bg-red-50' : 'bg-white'
      )}
      // A touch that starts on the overlay itself (the first press cut off by the iOS permission sheet).
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => void endPress(true)}
    >
      <p
        className={cn(
          'text-xs font-medium',
          isCancelling ? 'text-red-500' : 'text-primary'
        )}
      >
        {isCancelling ? t('releaseToCancel') : t('releaseToSend')}
      </p>

      <WaveformBars level={audioLevel} />

      <p className="text-lg font-semibold tabular-nums text-workspace-text">
        {formatDuration(duration)}
      </p>

      {isCancelling ? (
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500 text-white">
          <X className="h-6 w-6" />
        </div>
      ) : (
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white animate-pulse">
          <Mic className="h-6 w-6" />
        </div>
      )}

      <p className="text-xs text-workspace-muted">{t('slideToCancelHint')}</p>
    </div>
  ) : null;

  if (variant === 'labelled') {
    return (
      <>
        {overlay}
        <button
          type="button"
          disabled={disabled}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={() => void endPress(true)}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onContextMenu={(e) => e.preventDefault()}
          style={NO_TOUCH_CALLOUT}
          className={cn(
            'inline-flex h-10 select-none touch-none items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-white shadow-sm',
            'transition-colors hover:bg-primary/90 active:bg-primary/80',
            'disabled:cursor-not-allowed disabled:opacity-50'
          )}
        >
          <Mic className="h-4 w-4" aria-hidden />
          {isRecording ? t(isCancelling ? 'releaseToCancel' : 'releaseToSend') : t('holdToTalk')}
        </button>
      </>
    );
  }

  return (
    <>
      {overlay}
      <button
        type="button"
        disabled={disabled}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => void endPress(true)}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onContextMenu={(e) => e.preventDefault()}
        style={NO_TOUCH_CALLOUT}
        className={cn(
          'flex shrink-0 select-none touch-none items-center justify-center rounded-full text-workspace-muted',
          compact ? 'h-7 w-7' : 'h-8 w-8',
          'hover:bg-blue-50 hover:text-primary transition-colors',
          'disabled:opacity-50 disabled:cursor-not-allowed'
        )}
        aria-label={t('holdToTalk')}
      >
        <Mic className="h-4 w-4" />
      </button>
    </>
  );
}
