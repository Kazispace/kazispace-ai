'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Mic, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { VoiceSettingsMenu } from '@/components/voice/voice-settings-menu';
import { useVoiceRecorder } from '@/hooks/use-voice-recorder';
import { MIN_HOLD_MS } from '@/lib/radio/voice';
import { MAX_VOICE_RECORDING_SECONDS } from '@/lib/voice-input-api';
import { useVoiceSettings } from '@/lib/voice/settings';
import { useUIStore } from '@/lib/store';
import { cn } from '@/lib/utils';

interface VoiceRecordButtonProps {
  onRecordComplete: (audioBlob: Blob) => void;
  disabled?: boolean;
  /** Match denser Doubao card composer controls (~h-7). */
  compact?: boolean;
  /**
   * Write what the mic does next to it ("Tap to record" / "Hold to talk", following the setting). For a form whose
   * main answer is the voice (exam speaking questions); the composer keeps a bare icon among its other icons.
   */
  withLabel?: boolean;
}

/** Hold mode: a press shorter than this is a tap, not a recording: nothing is sent, and the hold hint is shown. */
export { MIN_HOLD_MS };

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

/**
 * The chat / exam mic. KAZI-1715: a small arrow beside it opens the shared mic settings (recognition language,
 * Hold to record). Hold to record off (default): tap to start, tap again or "Send" to send, "Cancel" to drop.
 * On: press and hold, release to send, slide up to cancel (KAZI-1713).
 */
export function VoiceRecordButton({
  onRecordComplete,
  disabled,
  compact = false,
  withLabel = false,
}: VoiceRecordButtonProps) {
  const t = useTranslations('spaces');
  const tVoice = useTranslations('voice');
  const showToast = useUIStore((s) => s.showToast);
  const { holdToRecord: holdSetting } = useVoiceSettings();
  const {
    isRecording,
    duration,
    audioLevel,
    error,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecorder();
  // A recording keeps the mode it started in: Hold to record changed in another tab (the `storage` event) must not
  // swap a tap recording's Send / Cancel for the hold overlay, or the other way round.
  const [modeAtStart, setModeAtStart] = useState<boolean | null>(null);
  if (isRecording && modeAtStart === null) setModeAtStart(holdSetting);
  else if (!isRecording && modeAtStart !== null) setModeAtStart(null);
  const holdToRecord = isRecording && modeAtStart !== null ? modeAtStart : holdSetting;

  const [isCancelling, setIsCancelling] = useState(false);
  const touchStartY = useRef(0);
  const autoStoppedRef = useRef(false);
  /** Hold mode: finger / mouse still down. A release before the microphone opened leaves nothing to send. */
  const pressedRef = useRef(false);
  const startedAtRef = useRef(0);
  /** Tap mode: the microphone is opening (getUserMedia is async); a second tap meanwhile is ignored. */
  const openingRef = useRef(false);

  const showHoldHint = useCallback(() => showToast(tVoice('holdHint'), 'info'), [showToast, tVoice]);

  const send = useCallback(async () => {
    const blob = await stopRecording();
    if (blob) onRecordComplete(blob);
    setIsCancelling(false);
  }, [stopRecording, onRecordComplete]);

  const cancel = useCallback(() => {
    cancelRecording();
    setIsCancelling(false);
  }, [cancelRecording]);

  // ---- Hold mode ----------------------------------------------------------------------------------------------

  const beginPress = useCallback(async () => {
    pressedRef.current = true;
    setIsCancelling(false);
    autoStoppedRef.current = false;
    const started = await startRecording();
    if (!started) return;
    startedAtRef.current = Date.now();
    // KAZI-1713: a tap lets go before the microphone opens. Recording on with no finger down left the
    // "release to send" overlay waiting for a release that had already happened.
    if (!pressedRef.current) {
      cancelRecording();
      showHoldHint();
    }
  }, [startRecording, cancelRecording, showHoldHint]);

  /** Shared by touch and mouse release. `cancelled` ⇒ slid away: nothing sent. */
  const endPress = useCallback(
    async (cancelled: boolean) => {
      if (!pressedRef.current) return;
      pressedRef.current = false;
      if (!isRecording) return; // still opening: beginPress cancels it when it lands
      if (cancelled) return cancel();
      if (Date.now() - startedAtRef.current < MIN_HOLD_MS) {
        cancelRecording();
        showHoldHint();
        return;
      }
      await send();
    },
    [isRecording, cancel, cancelRecording, showHoldHint, send],
  );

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

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (disabled) return;
      touchStartY.current = e.clientY;
      void beginPress();
    },
    [disabled, beginPress]
  );

  /** KAZI-1715 (executor 18394): a mouse slides up to cancel too, as the overlay's 「上滑取消」 hint says. */
  const slidUp = (e: { clientY: number }) => e.clientY - touchStartY.current < CANCEL_THRESHOLD_Y;
  const handleMouseUp = useCallback((e: React.MouseEvent) => void endPress(slidUp(e)), [endPress]);

  // A mouse released anywhere but on the button still ends the hold (KAZI-1713 executor, 18362: it ran to the cap),
  // and a mouse dragged up while held shows "release to cancel", like a finger.
  useEffect(() => {
    if (!isRecording || !holdToRecord) return;
    const onMove = (e: MouseEvent) => setIsCancelling(slidUp(e));
    const onUp = (e: MouseEvent) => void endPress(slidUp(e));
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isRecording, holdToRecord, endPress]);

  // ---- Tap mode -----------------------------------------------------------------------------------------------

  const handleTap = useCallback(async () => {
    if (disabled || openingRef.current) return;
    if (isRecording) return void (await send());
    openingRef.current = true;
    setIsCancelling(false);
    autoStoppedRef.current = false;
    await startRecording();
    openingRef.current = false;
  }, [disabled, isRecording, send, startRecording]);

  // ---- Both ---------------------------------------------------------------------------------------------------

  // Cap ordinary chat mic; mock-interview long audio uses a separate recorder.
  useEffect(() => {
    if (!isRecording || duration < MAX_VOICE_RECORDING_SECONDS) return;
    if (autoStoppedRef.current) return;
    autoStoppedRef.current = true;
    pressedRef.current = false;
    void (async () => {
      const blob = await stopRecording();
      showToast(
        t('voiceMaxDurationReached', { seconds: MAX_VOICE_RECORDING_SECONDS }),
        'info',
      );
      if (blob) onRecordComplete(blob);
    })();
  }, [duration, isRecording, stopRecording, onRecordComplete, showToast, t]);

  const label = holdToRecord ? tVoice('holdToTalk') : tVoice('tapToRecord');
  const settings = <VoiceSettingsMenu disabled={disabled || isRecording} />;

  if (error) {
    // KAZI-1713: refused, no / busy microphone, and "this browser cannot record" are different problems; say which
    // one. A touch screen never shows a `title`, so a tap says it too.
    const errorLabel = t(
      error === 'microphone_denied'
        ? 'voiceMicDenied'
        : error === 'microphone_unavailable'
          ? 'voiceMicUnavailable'
          : 'voiceRecordingUnsupported',
    );
    return (
      <div className="flex shrink-0 items-center">
        <button
          type="button"
          aria-disabled
          onClick={() => showToast(errorLabel, 'error')}
          className={cn(
            'flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-red-50 text-red-500',
            withLabel ? 'h-9 px-3 text-sm' : compact ? 'h-7 w-7' : 'h-8 w-8'
          )}
          aria-label={errorLabel}
          title={errorLabel}
          data-error={error}
        >
          <Mic className="h-4 w-4 shrink-0" aria-hidden />
          {withLabel ? <span className="text-left">{errorLabel}</span> : null}
        </button>
        {settings}
      </div>
    );
  }

  // KAZI-1713: the overlay is drawn *over* the pressed button, never in place of it. Touch events keep going to the
  // element the finger went down on; when React removed that button, touchmove (slide to cancel) and touchend
  // (release to send) went to a detached node and were lost.
  const overlay = isRecording ? (
    <div
      className={cn(
        'absolute inset-x-0 bottom-0 z-50 flex flex-col items-center gap-3 rounded-t-2xl px-6 pb-6 pt-4 transition-colors',
        isCancelling ? 'bg-red-50' : 'bg-white'
      )}
      data-testid="voice-recording-overlay"
    >
      <p className={cn('text-xs font-medium', isCancelling ? 'text-red-500' : 'text-primary')}>
        {holdToRecord
          ? isCancelling
            ? tVoice('releaseToCancel')
            : tVoice('releaseToSend')
          : tVoice('tapToSend')}
      </p>

      <WaveformBars level={audioLevel} />

      <p className="text-lg font-semibold tabular-nums text-workspace-text">{formatDuration(duration)}</p>

      {holdToRecord ? (
        <>
          {isCancelling ? (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500 text-white">
              <X className="h-6 w-6" />
            </div>
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white animate-pulse">
              <Mic className="h-6 w-6" />
            </div>
          )}
          <p className="text-xs text-workspace-muted">{tVoice('slideToCancel')}</p>
        </>
      ) : (
        <div className="flex items-center gap-8">
          <button
            type="button"
            onClick={cancel}
            aria-label={tVoice('cancel')}
            data-testid="voice-cancel"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-workspace-text"
          >
            <X className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => void send()}
            aria-label={tVoice('send')}
            data-testid="voice-send"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white"
          >
            <Check className="h-6 w-6" />
          </button>
        </div>
      )}
    </div>
  ) : null;

  const pressHandlers = holdToRecord
    ? {
        onTouchStart: handleTouchStart,
        onTouchMove: handleTouchMove,
        onTouchEnd: handleTouchEnd,
        onTouchCancel: () => void endPress(true),
        onMouseDown: handleMouseDown,
        onMouseUp: handleMouseUp,
        onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
        style: NO_TOUCH_CALLOUT,
      }
    : { onClick: () => void handleTap() };

  return (
    <>
      {overlay}
      <div
        className={cn(
          'flex shrink-0 items-center',
          // The speaking question: one outlined control, mic + words | arrow.
          withLabel && 'rounded-full border border-gray-300 bg-white pr-0.5'
        )}
        data-testid="voice-mic"
        data-mode={holdToRecord ? 'hold' : 'tap'}
      >
        <button
          type="button"
          disabled={disabled}
          {...pressHandlers}
          className={cn(
            'flex shrink-0 items-center justify-center rounded-full text-workspace-text transition-colors',
            'disabled:cursor-not-allowed disabled:opacity-50',
            holdToRecord && 'select-none touch-none',
            withLabel
              ? 'h-9 gap-1.5 pl-3 pr-1.5 text-sm hover:text-primary'
              : cn(compact ? 'h-7 w-7' : 'h-8 w-8', 'hover:bg-blue-50 hover:text-primary')
          )}
          aria-label={label}
          title={label}
        >
          <Mic className="h-4 w-4" aria-hidden />
          {withLabel ? <span>{label}</span> : null}
        </button>
        {withLabel ? <span className="h-5 w-px bg-gray-200" aria-hidden /> : null}
        {settings}
      </div>
    </>
  );
}
