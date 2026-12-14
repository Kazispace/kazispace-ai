'use client';

// R1-1 (KAZI-1672 PR #374 review): `telegram-web-app.js` now loads with `afterInteractive`,
// so it can finish downloading and executing *after* a mount effect has already run and
// given up on `isTelegramWebApp()` being false. The two call sites that make that one-shot
// check (useTmaInit, the TMA launch page) need to wait for the script to actually execute
// before concluding the visitor isn't in a Telegram Mini App.
let loaded = typeof window !== 'undefined' && Boolean(window.Telegram?.WebApp);
const listeners = new Set<() => void>();

export function markTmaScriptLoaded(): void {
  loaded = true;
  listeners.forEach((listener) => listener());
  listeners.clear();
}

/**
 * Resolves once telegram-web-app.js has executed, or after `timeoutMs` if it never does
 * (the overwhelmingly common case: nothing loaded it because this isn't a Telegram client).
 */
export function waitForTmaScript(timeoutMs = 4000): Promise<void> {
  if (loaded || typeof window === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    const onLoad = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      listeners.delete(onLoad);
      resolve();
    }, timeoutMs);
    listeners.add(onLoad);
  });
}

/** Test-only: reset the module-level "has it loaded yet" flag between test cases. */
export function resetTmaScriptReadyForTests(): void {
  loaded = typeof window !== 'undefined' && Boolean(window.Telegram?.WebApp);
  listeners.clear();
}
