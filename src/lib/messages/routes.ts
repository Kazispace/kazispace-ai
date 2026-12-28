/**
 * Messages: addresses, the tab used last, and the destinations a system message may open
 * (KAZI-1603; kazispace-ui `docs/patterns/messages.md`).
 */
import { articlePath } from '@/lib/guide';
import { subscriptionHref } from '@/lib/top-level-nav';

export type MessagesTab = 'system' | 'feedback' | 'community';
export const MESSAGES_TABS: readonly MessagesTab[] = ['system', 'feedback', 'community'] as const;

export function messagesHref(locale: string): string {
  return `/${locale}/messages`;
}

/** A system message as a sub-screen: back to Messages, no tab row. */
export function systemMessageHref(locale: string, id: number): string {
  return `/${locale}/messages/system/${id}`;
}

/**
 * The id in the address of a message, a question or a feedback. The server's ids are whole numbers and the rows the app holds carry them as
 * numbers, so the address is read back as one; anything else names no message. The same holds for a
 * question and for a feedback.
 */
export function messageIdOf(param: string): number | null {
  return /^[1-9]\d{0,15}$/.test(param) ? Number(param) : null;
}

/** The whole list of frequently asked questions (the tab shows the first five). */
export function faqListHref(locale: string): string {
  return `/${locale}/messages/feedback/faq`;
}

/** An answer. `from=form` when opened from Writing feedback: back returns there with everything kept. */
export function faqAnswerHref(locale: string, id: number, opts: { fromForm?: boolean } = {}): string {
  return `/${locale}/messages/feedback/faq/${id}${opts.fromForm ? '?from=form' : ''}`;
}

/** Writing feedback, with a kind already chosen when opened from an answer. */
export function feedbackFormHref(locale: string, category?: string | null): string {
  return `/${locale}/messages/feedback/new${category ? `?category=${encodeURIComponent(category)}` : ''}`;
}

/** A conversation: one feedback. */
export function feedbackThreadHref(locale: string, id: number): string {
  return `/${locale}/messages/feedback/${id}`;
}

// ── Community (messages.md, Community in full) ──────────────────────────────

/** Every reminder of Replies and notices (the tab shows the newest five). */
export function communityRemindersHref(locale: string): string {
  return `/${locale}/messages/community/notifications`;
}

export function groupFindHref(locale: string): string {
  return `/${locale}/messages/community/groups`;
}

/** Asking for a new group. */
export function groupRequestHref(locale: string): string {
  return `/${locale}/messages/community/groups/new`;
}

export function groupHref(locale: string, id: number): string {
  return `/${locale}/messages/community/groups/${id}`;
}

/** Writing a post in a group. */
export function postFormHref(locale: string, groupId: number): string {
  return `/${locale}/messages/community/groups/${groupId}/new`;
}

export function savedPostsHref(locale: string): string {
  return `/${locale}/messages/community/saved`;
}

export function postHref(locale: string, id: number): string {
  return `/${locale}/messages/community/posts/${id}`;
}

/**
 * What a reminder opens (Replies and notices): the app path sent with it, a post or a group. Any other value
 * is no destination, and the row does not look tappable.
 */
export function communityReminderDestination(locale: string, link: string | null): string | null {
  const match = link ? /^\/messages\/community\/(posts|groups)\/([1-9]\d{0,15})$/.exec(link) : null;
  if (!match) return null;
  return match[1] === 'posts' ? postHref(locale, Number(match[2])) : groupHref(locale, Number(match[2]));
}

/** Notification settings: a sub-screen of Me (messages.md, Notification settings in Me). */
export const NOTIFICATIONS_SEGMENT = 'notifications';
export function notificationSettingsHref(locale: string): string {
  return `/${locale}/${NOTIFICATIONS_SEGMENT}`;
}

/**
 * Opening a row: the app paths a system message may carry. Any other value is "no destination", so an
 * older app still shows the message. A path is added to the spec's table before the server sends it.
 *
 * `/billing` is Payments in Me; on the web that is the plan page, whose back link returns to Messages.
 * `/guide/<name>` is one of the China site's articles, which exist in Chinese only (KAZI-1811).
 */
export function systemMessageDestination(locale: string, link: string | null): string | null {
  if (link === '/billing') return subscriptionHref(locale, { fromMessages: true });
  const article = link ? /^\/guide\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(link) : null;
  if (article) return articlePath(article[1]);
  return null;
}

/**
 * System the first time, then the tab used last (Layout). Remembered per browser only, as Exam's mode is:
 * a lost value just means System again.
 */
export const MESSAGES_TAB_STORAGE_KEY = 'kazi.messages.tab';

export function readMessagesTab(): MessagesTab {
  if (typeof window === 'undefined') return 'system';
  try {
    const stored = window.localStorage.getItem(MESSAGES_TAB_STORAGE_KEY);
    return MESSAGES_TABS.includes(stored as MessagesTab) ? (stored as MessagesTab) : 'system';
  } catch {
    return 'system';
  }
}

export function writeMessagesTab(tab: MessagesTab): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MESSAGES_TAB_STORAGE_KEY, tab);
  } catch {
    /* storage unavailable: the tab is not remembered */
  }
}
