/**
 * What the app holds of Community (KAZI-1603; messages.md, Community in full): the reminders of Replies and
 * notices, the user's groups and requests, and who the user is here. A group's posts and a post's comments
 * are held by their own screens.
 */
import { create } from 'zustand';

import {
  getCommunityProfile,
  getCommunityReminders,
  getGroupRequests,
  getMyGroups,
  isMessagesOff,
  markCommunityRead,
} from '@/lib/messages/api';
import { useMessagesStore } from '@/lib/messages/store';
import type { CommunityGroup, CommunityGroupRequest, CommunityProfile, CommunityReminder } from '@/types/messages';

type Load = 'idle' | 'loading' | 'ready' | 'error';

interface CommunityState {
  reminders: { load: Load; items: CommunityReminder[]; next: number | null; more: 'idle' | 'loading' | 'error' };
  groups: {
    load: Load;
    items: CommunityGroup[];
    requests: CommunityGroupRequest[];
    /**
     * A post in one of the user's groups became popular since they last saw the section. Read from the
     * summary just before the groups are asked for, because asking is what turns the signal off: the
     * heading keeps its dot and its line for this showing of the section.
     */
    popularNew: boolean;
  };
  /** Null until read. */
  profile: CommunityProfile | null;
  loadReminders: () => Promise<void>;
  loadMoreReminders: () => Promise<void>;
  /** The server marks them all together; this is what clears the dots and the count. */
  markAllRead: () => Promise<boolean>;
  loadGroups: () => Promise<void>;
  loadProfile: () => Promise<CommunityProfile | null>;
  setProfile: (profile: CommunityProfile) => void;
  reset: () => void;
}

const EMPTY_REMINDERS: CommunityState['reminders'] = { load: 'idle', items: [], next: null, more: 'idle' };
const EMPTY_GROUPS: CommunityState['groups'] = { load: 'idle', items: [], requests: [], popularNew: false };

/** Answers that arrive after a sign-out, or after a newer request of the same kind, are dropped. */
let epoch = 0;
let remindersSeq = 0;
let groupsSeq = 0;

export const useCommunityStore = create<CommunityState>((set, get) => ({
  reminders: EMPTY_REMINDERS,
  groups: EMPTY_GROUPS,
  profile: null,

  loadReminders: async () => {
    const at = epoch;
    const seq = ++remindersSeq;
    if (get().reminders.load !== 'ready') set((s) => ({ reminders: { ...s.reminders, load: 'loading' } }));
    const res = await getCommunityReminders(null);
    if (at !== epoch || seq !== remindersSeq) return;
    if (res.success && res.data) {
      set({ reminders: { load: 'ready', items: res.data.items ?? [], next: res.data.next_before ?? null, more: 'idle' } });
    } else if (isMessagesOff(res)) {
      set({ reminders: { ...EMPTY_REMINDERS, load: 'ready' } });
    } else if (get().reminders.load !== 'ready') {
      set({ reminders: { ...EMPTY_REMINDERS, load: 'error' } });
    }
  },

  loadMoreReminders: async () => {
    const { next, more, load } = get().reminders;
    if (load !== 'ready' || next == null || more === 'loading') return;
    const at = epoch;
    const seq = remindersSeq;
    set((s) => ({ reminders: { ...s.reminders, more: 'loading' } }));
    const res = await getCommunityReminders(next);
    if (at !== epoch || seq !== remindersSeq) return;
    if (res.success && res.data) {
      const page = res.data;
      set((s) => {
        const seen = new Set(s.reminders.items.map((m) => m.id));
        return {
          reminders: {
            load: 'ready',
            items: [...s.reminders.items, ...(page.items ?? []).filter((m) => !seen.has(m.id))],
            next: page.next_before ?? null,
            more: 'idle',
          },
        };
      });
    } else {
      set((s) => ({ reminders: { ...s.reminders, more: 'error' } }));
    }
  },

  markAllRead: async () => {
    const unread = new Set(get().reminders.items.filter((m) => !m.read).map((m) => m.id));
    set((s) => ({ reminders: { ...s.reminders, items: s.reminders.items.map((m) => (m.read ? m : { ...m, read: true })) } }));
    const res = await markCommunityRead();
    if (!res.success) {
      set((s) => ({
        reminders: { ...s.reminders, items: s.reminders.items.map((m) => (unread.has(m.id) ? { ...m, read: false } : m)) },
      }));
    }
    void useMessagesStore.getState().refreshSummary();
    return res.success;
  },

  loadGroups: async () => {
    const at = epoch;
    const seq = ++groupsSeq;
    if (get().groups.load !== 'ready') set((s) => ({ groups: { ...s.groups, load: 'loading' } }));
    // The signal is read before the groups are asked for. With no summary yet, it is asked for first.
    const messages = useMessagesStore.getState();
    if (messages.summary == null && !messages.off) await messages.refreshSummary();
    if (at !== epoch || seq !== groupsSeq) return;
    const popularNew = useMessagesStore.getState().summary?.community.hot_new === true;
    const [mine, requests] = await Promise.all([getMyGroups(), getGroupRequests()]);
    if (at !== epoch || seq !== groupsSeq) return;
    if (mine.success && mine.data) {
      set({
        groups: {
          load: 'ready',
          items: mine.data.items ?? [],
          // The requests are a second list: failing, it leaves the groups shown.
          requests: requests.success && requests.data ? requests.data.items ?? [] : get().groups.requests,
          popularNew,
        },
      });
      // The server has turned the signal off: the tab's dot follows.
      if (popularNew) void useMessagesStore.getState().refreshSummary();
    } else if (isMessagesOff(mine)) {
      set({ groups: { ...EMPTY_GROUPS, load: 'ready' } });
    } else if (get().groups.load !== 'ready') {
      set({ groups: { ...EMPTY_GROUPS, load: 'error' } });
    }
  },

  loadProfile: async () => {
    const at = epoch;
    const res = await getCommunityProfile();
    if (at !== epoch) return null;
    if (res.success && res.data) {
      set({ profile: res.data });
      return res.data;
    }
    return get().profile;
  },

  setProfile: (profile) => set({ profile }),

  reset: () => {
    epoch += 1;
    set({ reminders: EMPTY_REMINDERS, groups: EMPTY_GROUPS, profile: null });
  },
}));

/** The user's group of a kind, a member or waiting: the one in the way of another group of that kind. */
export function myGroupOfKind(items: readonly CommunityGroup[], kind: string): CommunityGroup | null {
  return items.find((g) => g.kind === kind && g.membership != null) ?? null;
}
