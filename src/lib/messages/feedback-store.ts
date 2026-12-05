/**
 * What the app holds of Feedback (KAZI-1603; messages.md, Feedback in full): the questions, the user's own
 * feedback, and what is being written in the form. The form's content lives here, not in the screen, so that
 * opening an answer from the form and coming back keeps everything. Nothing is kept as a draft beyond that:
 * it is in memory only, and gone with the tab.
 */
import { create } from 'zustand';

import { getFaq, getFeedbackList, isMessagesOff } from '@/lib/messages/api';
import { screenshotList, type Screenshot, type ScreenshotList } from '@/lib/messages/screenshots';
import type { FaqItem, FeedbackTicket } from '@/types/messages';

type Load = 'idle' | 'loading' | 'ready' | 'error';

interface FeedbackState {
  faq: { load: Load; items: FaqItem[] };
  mine: { load: Load; items: FeedbackTicket[]; next: number | null; more: 'idle' | 'loading' | 'error' };
  form: { category: string | null; text: string; shots: readonly Screenshot[] };
  loadFaq: () => Promise<void>;
  loadMine: () => Promise<void>;
  loadMoreMine: () => Promise<void>;
  /** A row the app has newer fields for (a conversation was opened, a message sent, it was closed). */
  putTicket: (ticket: FeedbackTicket) => void;
  setForm: (change: Partial<Pick<FeedbackState['form'], 'category' | 'text'>>) => void;
  /** The form's screenshots. */
  shots: ScreenshotList;
  /** The form was sent: empty it, deleting nothing. */
  formSent: () => void;
  /** The form was discarded: empty it, deleting the screenshots uploaded for it. */
  discardForm: () => void;
  reset: () => void;
}

const EMPTY_FAQ: FeedbackState['faq'] = { load: 'idle', items: [] };
const EMPTY_MINE: FeedbackState['mine'] = { load: 'idle', items: [], next: null, more: 'idle' };
const EMPTY_FORM: FeedbackState['form'] = { category: null, text: '', shots: [] };

/** Answers that arrive after a sign-out, or after a newer request of the same kind, are dropped. */
let epoch = 0;
let faqSeq = 0;
let mineSeq = 0;

export const useFeedbackStore = create<FeedbackState>((set, get) => ({
  faq: EMPTY_FAQ,
  mine: EMPTY_MINE,
  form: EMPTY_FORM,

  loadFaq: async () => {
    const at = epoch;
    const seq = ++faqSeq;
    if (get().faq.load !== 'ready') set((s) => ({ faq: { ...s.faq, load: 'loading' } }));
    const res = await getFaq();
    if (at !== epoch || seq !== faqSeq) return;
    if (res.success && res.data) set({ faq: { load: 'ready', items: res.data.items ?? [] } });
    // Switched off (`404`): the empty line, no error.
    else if (isMessagesOff(res)) set({ faq: { load: 'ready', items: [] } });
    else if (get().faq.load !== 'ready') set({ faq: { load: 'error', items: [] } });
  },

  loadMine: async () => {
    const at = epoch;
    const seq = ++mineSeq;
    if (get().mine.load !== 'ready') set((s) => ({ mine: { ...s.mine, load: 'loading' } }));
    const res = await getFeedbackList(null);
    if (at !== epoch || seq !== mineSeq) return;
    if (res.success && res.data) {
      set({ mine: { load: 'ready', items: res.data.items ?? [], next: res.data.next_before ?? null, more: 'idle' } });
    } else if (isMessagesOff(res)) {
      set({ mine: { ...EMPTY_MINE, load: 'ready' } });
    } else if (get().mine.load !== 'ready') {
      set({ mine: { ...EMPTY_MINE, load: 'error' } });
    }
  },

  loadMoreMine: async () => {
    const { next, more, load } = get().mine;
    if (load !== 'ready' || next == null || more === 'loading') return;
    const at = epoch;
    const seq = mineSeq;
    set((s) => ({ mine: { ...s.mine, more: 'loading' } }));
    const res = await getFeedbackList(next);
    if (at !== epoch || seq !== mineSeq) return;
    if (res.success && res.data) {
      const page = res.data;
      set((s) => {
        const seen = new Set(s.mine.items.map((t) => t.id));
        return {
          mine: {
            load: 'ready',
            items: [...s.mine.items, ...(page.items ?? []).filter((t) => !seen.has(t.id))],
            next: page.next_before ?? null,
            more: 'idle',
          },
        };
      });
    } else {
      set((s) => ({ mine: { ...s.mine, more: 'error' } }));
    }
  },

  putTicket: (ticket) =>
    set((s) => ({
      mine: { ...s.mine, items: s.mine.items.map((t) => (t.id === ticket.id ? { ...t, ...ticket } : t)) },
    })),

  setForm: (change) => set((s) => ({ form: { ...s.form, ...change } })),

  shots: screenshotList(
    () => get().form.shots,
    (update) => set((s) => ({ form: { ...s.form, shots: update(s.form.shots) } }))
  ),

  formSent: () => {
    get().shots.sent();
    set({ form: EMPTY_FORM });
  },

  discardForm: () => {
    get().shots.discard();
    set({ form: EMPTY_FORM });
  },

  reset: () => {
    epoch += 1;
    // Signing out drops what was being written. Its screenshots are not deleted here: there is no session
    // left to delete them with.
    get().shots.sent();
    set({ faq: EMPTY_FAQ, mine: EMPTY_MINE, form: EMPTY_FORM });
  },
}));

/** Up to `max` questions of one kind (Writing feedback: answers that may help). */
export function faqOfCategory(items: readonly FaqItem[], category: string | null, max: number): FaqItem[] {
  return category ? items.filter((f) => f.category === category).slice(0, max) : [];
}
