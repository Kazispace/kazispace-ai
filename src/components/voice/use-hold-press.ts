'use client';

/**
 * KAZI-1715, Hold to record, for a mic that has no "cancel" (Live room, Scenes: the pieces are uploaded while the
 * user talks): press starts, release ends. The pointer is captured, so the release reaches the button wherever the
 * finger is lifted, and the button must stay mounted while held (render one element for ready and recording).
 *
 * A release before the microphone has opened ends it as soon as it opens, unless something else took over first
 * (`interrupted`: the "explain first" card or the blocked-microphone help) — then the press asked nothing to record.
 */
import { useCallback, useEffect, useRef } from 'react';

export function useHoldPress({
  recording,
  interrupted,
  onStart,
  onEnd,
}: {
  recording: boolean;
  interrupted: boolean;
  onStart: () => void;
  onEnd: () => void;
}) {
  const pendingEnd = useRef(false);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  useEffect(() => {
    if (recording && pendingEnd.current) {
      pendingEnd.current = false;
      onEndRef.current();
    }
  }, [recording]);

  useEffect(() => {
    if (interrupted) pendingEnd.current = false;
  }, [interrupted]);

  const release = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      if (recording) onEndRef.current();
      else if (!interrupted) pendingEnd.current = true;
    },
    [recording, interrupted]
  );

  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      pendingEnd.current = false;
      if (!recording) onStart();
    },
    onPointerUp: release,
    onPointerCancel: release,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    style: { WebkitTouchCallout: 'none' } as React.CSSProperties,
  };
}
