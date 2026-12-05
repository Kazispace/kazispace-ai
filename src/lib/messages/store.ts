/**
 * What the app holds of Messages (KAZI-1603; kazispace-ui `docs/patterns/messages.md`): the unread summary,
 * read by the navigation and the tab row, and the System list, read by the tab and by the message screen
 * (which is drawn from the row the list already holds; there is no request for one message).
 *
 * The counts come from the server: after an action that changes one, the summary is asked for again and
 * nothing is counted here.
 */
import { create } from 'zustand';

import {
  clearSystemMessages,
  deleteSystemMessage,
  getMessagesSummary,
  getSystemMessages,
  isMessagesOff,
  markSystemMessagesRead,
} from '@/lib/messages/api';
import type { MessagesSummary, SystemMessage } from '@/types/messages';

type Load = 'idle' | 'loading' | 'ready' | 'error';

interface MessagesState {
  /** null: not known (not asked yet, or the summary failed): no dots, and the lists still load. */
  summary: MessagesSummary | null;
  /** True once the summary answered `404`: empty lines everywhere, no dots, no error, no list request. */
  off: boolean;
  system: {
    load: Load;
    items: SystemMessage[];
    next: number | null;
    /** The next page: `error` shows Try again under the rows already shown. */
    more: 'idle' | 'loading' | 'error';
  };
  refreshSummary: () => Promise<void>;
  loadSystem: () => Promise<void>;
  loadMoreSystem: () => Promise<void>;
  markSystemRead: (id: number) => void;
  markAllSystemRead: () => Promise<boolean>;
  deleteSystem: (id: number) => Promise<boolean>;
  clearSystem: () => Promise<boolean>;
  reset: () => void;
}

const EMPTY_SYSTEM: MessagesState['system'] = { load: 'idle', items: [], next: null, more: 'idle' };

/** Answers that arrive after a sign-out, or after a newer request of the same kind, are dropped. */
let epoch = 0;
let summarySeq = 0;
let systemSeq = 0;

export const useMessagesStore = create<MessagesState>((set, get) => ({
  summary: null,
  off: false,
  system: EMPTY_SYSTEM,

  refreshSummary: async () => {
    const at = epoch;
    const seq = ++summarySeq;
    const res = await getMessagesSummary();
    if (at !== epoch || seq !== summarySeq) return;
    if (res.success && res.data) set({ summary: res.data, off: false });
    else if (isMessagesOff(res)) set({ summary: null, off: true, system: { ...EMPTY_SYSTEM, load: 'ready' } });
    // Any other failure: no dots. The lists still load (States).
    else set({ summary: null });
  },

  loadSystem: async () => {
    if (get().off) {
      set({ system: { ...EMPTY_SYSTEM, load: 'ready' } });
      return;
    }
    const at = epoch;
    const seq = ++systemSeq;
    // Rows already on screen stay while the list is read again; the skeleton is for the first load only.
    if (get().system.load !== 'ready') set((s) => ({ system: { ...s.system, load: 'loading' } }));
    const res = await getSystemMessages(null);
    if (at !== epoch || seq !== systemSeq) return;
    if (res.success && res.data) {
      set({ system: { load: 'ready', items: res.data.items ?? [], next: res.data.next_before ?? null, more: 'idle' } });
    } else if (isMessagesOff(res)) {
      set({ system: { ...EMPTY_SYSTEM, load: 'ready' } });
    } else if (get().system.load !== 'ready') {
      set({ system: { ...EMPTY_SYSTEM, load: 'error' } });
    }
  },

  loadMoreSystem: async () => {
    const { next, more, load } = get().system;
    if (load !== 'ready' || next == null || more === 'loading') return;
    const at = epoch;
    const seq = systemSeq;
    set((s) => ({ system: { ...s.system, more: 'loading' } }));
    const res = await getSystemMessages(next);
    // A reload of the first page while this one was on its way: its rows belong to the old list.
    if (at !== epoch || seq !== systemSeq) return;
    if (res.success && res.data) {
      const page = res.data;
      set((s) => {
        const seen = new Set(s.system.items.map((m) => m.id));
        return {
          system: {
            load: 'ready',
            items: [...s.system.items, ...(page.items ?? []).filter((m) => !seen.has(m.id))],
            next: page.next_before ?? null,
            more: 'idle',
          },
        };
      });
    } else {
      set((s) => ({ system: { ...s.system, more: 'error' } }));
    }
  },

  /**
   * Opening a row: read at once, without waiting for the server. If the request fails the row stays read
   * on screen, and the next load of the list shows what the server has.
   */
  markSystemRead: (id) => {
    const row = get().system.items.find((m) => m.id === id);
    if (!row || row.read) return;
    set((s) => ({ system: { ...s.system, items: s.system.items.map((m) => (m.id === id ? { ...m, read: true } : m)) } }));
    void markSystemMessagesRead({ ids: [id] }).then(() => get().refreshSummary());
  },

  markAllSystemRead: async () => {
    const before = get().system.items;
    set((s) => ({ system: { ...s.system, items: s.system.items.map((m) => (m.read ? m : { ...m, read: true })) } }));
    const res = await markSystemMessagesRead({ all: true });
    if (!res.success) {
      // Put back only the rows this action marked: a row opened meanwhile stays read.
      const unread = new Set(before.filter((m) => !m.read).map((m) => m.id));
      set((s) => ({
        system: { ...s.system, items: s.system.items.map((m) => (unread.has(m.id) ? { ...m, read: false } : m)) },
      }));
    }
    void get().refreshSummary();
    return res.success;
  },

  /** The row goes at once. If the server refuses, it comes back where it was. Already gone (`404`) is not an error. */
  deleteSystem: async (id) => {
    const items = get().system.items;
    const index = items.findIndex((m) => m.id === id);
    if (index < 0) return true;
    const row = items[index];
    const after = items[index + 1]?.id ?? null;
    set((s) => ({ system: { ...s.system, items: s.system.items.filter((m) => m.id !== id) } }));
    const res = await deleteSystemMessage(id);
    const ok = res.success || res.status === 404;
    if (!ok) {
      set((s) => {
        if (s.system.items.some((m) => m.id === id)) return s;
        const at = after ? s.system.items.findIndex((m) => m.id === after) : -1;
        const next = [...s.system.items];
        next.splice(at < 0 ? next.length : at, 0, row);
        return { system: { ...s.system, items: next } };
      });
    }
    void get().refreshSummary();
    return ok;
  },

  clearSystem: async () => {
    const res = await clearSystemMessages();
    if (!res.success) return false;
    // What stays is the server's to say (Account security, and anything that arrived meanwhile).
    await get().loadSystem();
    void get().refreshSummary();
    return true;
  },

  reset: () => {
    epoch += 1;
    set({ summary: null, off: false, system: EMPTY_SYSTEM });
  },
}));

export function unreadOf(summary: MessagesSummary | null, tab: 'system' | 'feedback' | 'community'): boolean {
  if (!summary) return false;
  // Community's dot also shows while the popular-post signal is on (Unread).
  if (tab === 'community') return summary.community.unread > 0 || summary.community.hot_new === true;
  return summary[tab].unread > 0;
}
