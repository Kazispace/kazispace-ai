'use client';

import { useSyncExternalStore } from 'react';

const FINE_POINTER_MEDIA_QUERY = '(pointer: fine)';

function subscribe(onStoreChange: () => void): () => void {
  const media = window.matchMedia(FINE_POINTER_MEDIA_QUERY);
  media.addEventListener('change', onStoreChange);
  return () => media.removeEventListener('change', onStoreChange);
}

function getSnapshot(): boolean {
  return window.matchMedia(FINE_POINTER_MEDIA_QUERY).matches;
}

/** SSR + first paint: treat as not-fine-pointer (mobile/touch) until client snapshot applies. */
function getServerSnapshot(): boolean {
  return false;
}

/**
 * True for a mouse/trackpad-driven device, false for touch-only (phones, most tablets).
 * KAZI-1672 (PR #374 follow-up): gates the WeChat QR step's auto-open on this -- a touch-only
 * visitor can't scan a code on the same screen it's shown on, so auto-opening it there is pure
 * cost with no possible benefit (an extra `/auth/wechat/start` write, and a dead-end UI state
 * the visitor has to back out of). Via `useSyncExternalStore` for the same reason as
 * `useIsDesktop`: no hydration-mismatch warning from a value SSR can't know.
 */
export function useHasFinePointer(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
