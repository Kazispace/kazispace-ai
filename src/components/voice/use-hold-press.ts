'use client';

/**
 * KAZI-1715, Hold to record, for a mic that has no "cancel" (Live room, Scenes: the pieces are uploaded while the
 * user talks): press starts, release ends. The pointer is captured, so the release reaches the button wherever the
 * finger is lifted, and the button must stay mounted while held (render one element for ready and recording).
 *
 * A release before the microphone has opened ends it as soon as it opens, unless something else took over first
 * (`interrupted`: the "explain first" card or the blocked-microphone help) — then the press asked nothing to record.
 *
 * A press shorter than `MIN_HOLD_MS` is not speech (mic-settings.md: "sends nothing"): it ends with `onShort`
 * (drop the recording, show the hold hint) instead of `onEnd`, as the chat and radio microphones do.
 */
import { useCallback, useEffect, useRef } from 'react';
import { MIN_HOLD_MS } from '@/lib/radio/voice';

export function useHoldPress({
  recording,
  interrupted,
  onStart,
  onEnd,
  onShort,
}: {
  recording: boolean;
  interrupted: boolean;
  onStart: () => void;
  onEnd: () => void;
  /** A release under `MIN_HOLD_MS`. */
  onShort: () => void;
}) {
  const pendingEnd = useRef(false);
  const pressedAt = useRef(0);
  const releasedShort = useRef(false);
  const cb = useRef({ onEnd, onShort });
  cb.current = { onEnd, onShort };
  const end = (short: boolean) => (short ? cb.current.onShort() : cb.current.onEnd());

  useEffect(() => {
    if (recording && pendingEnd.current) {
      pendingEnd.current = false;
      end(releasedShort.current);
    }
  }, [recording]);

  useEffect(() => {
    if (interrupted) pendingEnd.current = false;
  }, [interrupted]);

  const release = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      const short = Date.now() - pressedAt.current < MIN_HOLD_MS;
      if (recording) end(short);
      else if (!interrupted) {
        pendingEnd.current = true;
        releasedShort.current = short;
      }
    },
    [recording, interrupted]
  );

  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      pendingEnd.current = false;
      pressedAt.current = Date.now();
      if (!recording) onStart();
    },
    onPointerUp: release,
    onPointerCancel: release,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    style: { WebkitTouchCallout: 'none' } as React.CSSProperties,
  };
}
