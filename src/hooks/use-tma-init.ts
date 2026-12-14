'use client';

import { useEffect } from 'react';
import { authTelegramWebapp, getMe } from '@/lib/api-client';
import { getAuthToken } from '@/lib/auth';
import { syncMasterSession } from '@/lib/master-session';
import { captureStartParamFromContext } from '@/lib/tma-routing';
import { waitForTmaScript } from '@/lib/tma-script-ready';
import {
  applyTelegramTheme,
  expandTelegramWebApp,
  getInitData,
  isTelegramWebApp,
  readyTelegramWebApp,
} from '@/lib/telegram';
import { useAuthStore, useUIStore } from '@/lib/store';

async function authenticateWithInitData(): Promise<boolean> {
  const initData = getInitData();
  if (!initData) return false;

  const res = await authTelegramWebapp(initData);
  if (!res.success || !res.data?.access_token) {
    return false;
  }

  const token = res.data.access_token;
  // Region session persisted inside authTelegramWebapp (KAZI-533).

  const me = await getMe();
  if (me.success && me.data) {
    useAuthStore.getState().login(token, me.data);
    await syncMasterSession();
    return true;
  }

  // KAZI-577 R2: /me failure is fail-closed — no token-only half-auth.
  useAuthStore.getState().logout();
  return false;
}

export function useTmaInit() {
  const setTelegramMiniApp = useUIStore((s) => s.setTelegramMiniApp);
  const setTmaInitComplete = useUIStore((s) => s.setTmaInitComplete);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      // telegram-web-app.js injects `window.Telegram.WebApp` on every page load
      // (TmaScript is global). Only treat this as TMA when initData is present —
      // otherwise SessionNavShell would skip the whole desktop nav chrome.
      //
      // R1-1: the script loads with `afterInteractive` now, so it can still be in
      // flight when this effect first runs. Wait for it once before giving up --
      // everyone who isn't in a Telegram client just pays the (bounded) wait with no
      // visible effect, since nothing here renders while it resolves.
      if (!isTelegramWebApp()) {
        await waitForTmaScript();
        if (cancelled) return;
      }
      if (!isTelegramWebApp()) return;

      setTelegramMiniApp(true);
      readyTelegramWebApp();
      expandTelegramWebApp();
      applyTelegramTheme();

      if (!getAuthToken()) {
        await authenticateWithInitData();
      }

      captureStartParamFromContext();
      setTmaInitComplete(true);
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [setTelegramMiniApp, setTmaInitComplete]);
}

export async function reauthTelegramIfPossible(): Promise<boolean> {
  if (!isTelegramWebApp()) return false;
  return authenticateWithInitData();
}
