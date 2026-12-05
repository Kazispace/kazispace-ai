'use client';

import { useEffect } from 'react';

import { useAuthReady } from '@/hooks/use-auth-ready';
import { useCommunityStore } from '@/lib/messages/community-store';
import { useFeedbackStore } from '@/lib/messages/feedback-store';
import { useMessagesStore } from '@/lib/messages/store';
import { useAuthStore, useUIStore } from '@/lib/store';

/**
 * Asks for the unread summary (KAZI-1603; messages.md, Data): with a signed-in user, when the app starts
 * and when it comes back to the foreground. Messages itself asks again when it is opened and after each
 * action that changes a count. There is no push. Signing out, or another user signing in, drops what is held.
 */
export function MessagesSummarySync() {
  const { ready, authenticated } = useAuthReady();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  // The Telegram Mini App has no Messages destination (kazispace-ui D20).
  const isTelegramMiniApp = useUIStore((s) => s.isTelegramMiniApp);

  useEffect(() => {
    if (!ready || !authenticated || isTelegramMiniApp) return;
    const { refreshSummary, reset } = useMessagesStore.getState();
    void refreshSummary();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void useMessagesStore.getState().refreshSummary();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      reset();
      useFeedbackStore.getState().reset();
      useCommunityStore.getState().reset();
    };
  }, [ready, authenticated, userId, isTelegramMiniApp]);

  return null;
}
