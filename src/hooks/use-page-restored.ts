'use client';

import { useEffect, useRef } from 'react';

/**
 * KAZI-1756 — run `onRestored` when the browser shows this page again from its back/forward cache (`pageshow` with
 * `persisted`), e.g. after Back from the provider's payment page. Such a page comes back exactly as it was left, so a
 * screen that set "leaving…" before navigating away must undo it here, or the user is left with a disabled button.
 */
export function usePageRestored(onRestored: () => void): void {
  const cb = useRef(onRestored);
  cb.current = onRestored;
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) cb.current();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
}
