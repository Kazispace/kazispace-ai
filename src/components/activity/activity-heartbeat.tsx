'use client';

import { useEffect } from 'react';

import { useAuthReady } from '@/hooks/use-auth-ready';
import { startHeartbeat } from '@/lib/activity/heartbeat';
import { useAuthStore, useUIStore } from '@/lib/store';

/**
 * Sends the usage-time heartbeat while a user is signed in (KAZI-1836; `lib/activity/heartbeat.ts`). The
 * Telegram Mini App reports itself as `tma`, everything else as `web`. Renders nothing.
 */
export function ActivityHeartbeat() {
  const { ready, authenticated } = useAuthReady();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const isTelegramMiniApp = useUIStore((s) => s.isTelegramMiniApp);

  useEffect(() => {
    if (!ready || !authenticated || userId === null) return;
    return startHeartbeat(isTelegramMiniApp ? 'tma' : 'web');
  }, [ready, authenticated, userId, isTelegramMiniApp]);

  return null;
}
