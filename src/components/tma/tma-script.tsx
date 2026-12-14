'use client';

import Script from 'next/script';
import { markTmaScriptLoaded } from '@/lib/tma-script-ready';

export function TmaScript() {
  // KAZI-1672 (issue 1, root cause): this is rendered in the root layout, so it loads on
  // *every* page -- including ones, like /login, that nothing in this codebase has ever
  // asked to wait on it. `beforeInteractive` used to mean exactly that anyway: Next.js
  // blocks hydration of the whole page on this one external script settling (loading or
  // erroring) before anything becomes interactive. `telegram.org` is unreachable from
  // mainland China; a blocked host there often doesn't fail fast (the connection attempt
  // can sit for many seconds before the browser gives up), so every visitor on a host
  // where this is blocked rode that out on every page load, read as a long, content-free
  // spin. This was mistaken for a slow session-resume check (see AUTH_RESUME_GRACE_MS in
  // login/page.tsx, a real but separate issue) until traced to this script directly.
  //
  // `afterInteractive` still loads this early -- right as hydration starts, not deferred to
  // idle -- so it just stops blocking hydration on an external, sometimes network-blocked
  // script that 99%+ of visitors -- everyone not opening this site inside Telegram's own app,
  // where telegram.org is never blocked -- have no reason to wait on.
  //
  // R1-1 (PR #374 review): this does mean the script can now finish loading *after* a mount
  // effect has already run and given up on `window.Telegram.WebApp` being present. The two
  // places that check for it on mount (useTmaInit, the TMA launch page) use
  // `waitForTmaScript()` from `@/lib/tma-script-ready` to wait for this `onLoad` before
  // concluding the visitor isn't in a Telegram Mini App.
  return (
    <Script
      src="https://telegram.org/js/telegram-web-app.js"
      strategy="afterInteractive"
      onLoad={markTmaScriptLoaded}
    />
  );
}
