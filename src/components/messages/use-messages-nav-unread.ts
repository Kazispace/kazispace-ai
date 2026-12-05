'use client';

import { useMessagesStore } from '@/lib/messages/store';

/**
 * The Messages navigation item's dot (tab bar and rail, States): while the three counts add up to more than
 * zero. The popular-post signal does not light it (messages.md, Unread).
 */
export function useMessagesNavUnread(): boolean {
  return useMessagesStore((s) => (s.summary?.total_unread ?? 0) > 0);
}
