/**
 * KAZI-1603 (kazispace-ui `docs/patterns/messages.md`): what the app holds of Messages.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getMessagesSummary: vi.fn(),
  getSystemMessages: vi.fn(),
  markSystemMessagesRead: vi.fn(),
  deleteSystemMessage: vi.fn(),
  clearSystemMessages: vi.fn(),
}));
vi.mock('@/lib/messages/api', async (orig) => ({ ...(await orig<typeof import('@/lib/messages/api')>()), ...api }));

import { unreadOf, useMessagesStore } from '@/lib/messages/store';
import { formatRowTime } from '@/lib/messages/format';
import { systemMessageDestination } from '@/lib/messages/routes';
import { isTopLevelScreen, resolveTopLevelDestination, subscriptionHref } from '@/lib/top-level-nav';
import type { MessagesSummary, SystemMessage } from '@/types/messages';

const ok = <T,>(data: T) => ({ success: true, data, status: 200 });
const fail = (status: number, errorCode?: string) => ({ success: false, status, errorCode });
const summary = (system = 0, feedback = 0, community = 0, hot = false): MessagesSummary => ({
  system: { unread: system },
  feedback: { unread: feedback },
  community: { unread: community, hot_new: hot },
  total_unread: system + feedback + community,
});
const msg = (id: number, over: Partial<SystemMessage> = {}): SystemMessage => ({
  id,
  category: 'learning',
  title: `title ${id}`,
  body: `body ${id}`,
  link: null,
  read: false,
  deletable: true,
  created_at: '2026-12-01T08:00:00Z',
  ...over,
});
const store = () => useMessagesStore.getState();
const ids = () => store().system.items.map((m) => m.id);
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.getMessagesSummary.mockResolvedValue(ok(summary()));
  api.markSystemMessagesRead.mockResolvedValue({ success: true, status: 204 });
  store().reset();
});

describe('the summary', () => {
  it('a plain 404 means Messages is switched off: empty lists, no dots, and no list request', async () => {
    // `apiRequest` rewrites the code of a plain 404; the status is what is read.
    api.getMessagesSummary.mockResolvedValue(fail(404, 'REGION_ACCOUNT_NOT_FOUND'));
    await store().refreshSummary();
    expect(store().off).toBe(true);
    expect(store().summary).toBeNull();
    await store().loadSystem();
    expect(api.getSystemMessages).not.toHaveBeenCalled();
    expect(store().system).toMatchObject({ load: 'ready', items: [] });
  });

  it('any other failure: no dots, and the lists still load', async () => {
    api.getMessagesSummary.mockResolvedValue(fail(500));
    api.getSystemMessages.mockResolvedValue(ok({ items: [msg(1)], next_before: null }));
    await store().refreshSummary();
    expect(store().off).toBe(false);
    expect(unreadOf(store().summary, 'system')).toBe(false);
    await store().loadSystem();
    expect(ids()).toEqual([1]);
  });

  it('switched on again, the lists are asked for again', async () => {
    api.getMessagesSummary.mockResolvedValueOnce(fail(404)).mockResolvedValue(ok(summary(1)));
    api.getSystemMessages.mockResolvedValue(ok({ items: [msg(1)], next_before: null }));
    await store().refreshSummary();
    await store().refreshSummary();
    expect(store().off).toBe(false);
    await store().loadSystem();
    expect(ids()).toEqual([1]);
  });

  it("a tab's dot follows its own count; Community's also follows the popular-post signal", () => {
    expect(unreadOf(summary(1), 'system')).toBe(true);
    expect(unreadOf(summary(1), 'feedback')).toBe(false);
    expect(unreadOf(summary(0, 0, 0, true), 'community')).toBe(true);
    expect(unreadOf(null, 'community')).toBe(false);
  });

  it('an answer that arrives after sign-out is dropped', async () => {
    let answer: (v: unknown) => void = () => {};
    api.getMessagesSummary.mockReturnValue(new Promise((r) => (answer = r)));
    const pending = store().refreshSummary();
    store().reset();
    answer(ok(summary(3)));
    await pending;
    expect(store().summary).toBeNull();
  });
});

describe('the System list', () => {
  it('loads 20 at a time and adds the next page once', async () => {
    api.getSystemMessages
      .mockResolvedValueOnce(ok({ items: [msg(1), msg(2)], next_before: 77 }))
      .mockResolvedValueOnce(ok({ items: [msg(2), msg(3)], next_before: null }));
    await store().loadSystem();
    expect(api.getSystemMessages).toHaveBeenLastCalledWith(null);
    await store().loadMoreSystem();
    expect(api.getSystemMessages).toHaveBeenLastCalledWith(77);
    expect(ids()).toEqual([1, 2, 3]);
    expect(store().system.next).toBeNull();
    await store().loadMoreSystem();
    expect(api.getSystemMessages).toHaveBeenCalledTimes(2);
  });

  it('a page that fails keeps the rows already shown, to try again', async () => {
    api.getSystemMessages
      .mockResolvedValueOnce(ok({ items: [msg(1)], next_before: 77 }))
      .mockResolvedValueOnce(fail(500))
      .mockResolvedValueOnce(ok({ items: [msg(2)], next_before: null }));
    await store().loadSystem();
    await store().loadMoreSystem();
    expect(store().system).toMatchObject({ load: 'ready', more: 'error', next: 77 });
    expect(ids()).toEqual([1]);
    await store().loadMoreSystem();
    expect(ids()).toEqual([1, 2]);
  });

  it('a first load that fails is an error; a later reload that fails keeps the rows', async () => {
    api.getSystemMessages.mockResolvedValueOnce(fail(500));
    await store().loadSystem();
    expect(store().system.load).toBe('error');
    api.getSystemMessages.mockResolvedValueOnce(ok({ items: [msg(1)], next_before: null })).mockResolvedValueOnce(fail(500));
    await store().loadSystem();
    await store().loadSystem();
    expect(store().system.load).toBe('ready');
    expect(ids()).toEqual([1]);
  });

  it('opening a row marks it read at once, sends its id, and asks for the counts again', async () => {
    api.getSystemMessages.mockResolvedValue(ok({ items: [msg(1), msg(2, { read: true })], next_before: null }));
    await store().loadSystem();
    api.getMessagesSummary.mockClear();
    store().markSystemRead(1);
    expect(store().system.items[0].read).toBe(true);
    expect(api.markSystemMessagesRead).toHaveBeenCalledWith({ ids: [1] });
    await flush();
    expect(api.getMessagesSummary).toHaveBeenCalledTimes(1);
    // Already read: nothing is sent.
    store().markSystemRead(2);
    expect(api.markSystemMessagesRead).toHaveBeenCalledTimes(1);
  });

  it('a row stays read on screen when marking it fails', async () => {
    api.getSystemMessages.mockResolvedValue(ok({ items: [msg(1)], next_before: null }));
    api.markSystemMessagesRead.mockResolvedValue(fail(500));
    await store().loadSystem();
    store().markSystemRead(1);
    await flush();
    expect(store().system.items[0].read).toBe(true);
  });

  it('Mark all as read sends `all`, and puts the rows back if the server refuses', async () => {
    api.getSystemMessages.mockResolvedValue(ok({ items: [msg(1), msg(2, { read: true }), msg(3)], next_before: null }));
    await store().loadSystem();
    expect(await store().markAllSystemRead()).toBe(true);
    expect(api.markSystemMessagesRead).toHaveBeenCalledWith({ all: true });
    expect(store().system.items.every((m) => m.read)).toBe(true);

    await store().loadSystem();
    api.markSystemMessagesRead.mockResolvedValue(fail(500));
    expect(await store().markAllSystemRead()).toBe(false);
    expect(store().system.items.map((m) => m.read)).toEqual([false, true, false]);
  });

  it('deleting removes the row at once; a refusal puts it back where it was', async () => {
    api.getSystemMessages.mockResolvedValue(ok({ items: [msg(1), msg(2), msg(3)], next_before: null }));
    await store().loadSystem();
    let answer: (v: unknown) => void = () => {};
    api.deleteSystemMessage.mockReturnValue(new Promise((r) => (answer = r)));
    const pending = store().deleteSystem(2);
    expect(ids()).toEqual([1, 3]);
    answer(fail(409, 'mc_security_not_deletable'));
    expect(await pending).toBe(false);
    expect(ids()).toEqual([1, 2, 3]);
  });

  it('deleting a message that is already gone removes the row without an error', async () => {
    api.getSystemMessages.mockResolvedValue(ok({ items: [msg(1), msg(2)], next_before: null }));
    await store().loadSystem();
    api.deleteSystemMessage.mockResolvedValue(fail(404));
    expect(await store().deleteSystem(1)).toBe(true);
    expect(ids()).toEqual([2]);
  });

  it('Clear all shows what the server kept', async () => {
    const security = msg(9, { category: 'security', deletable: false });
    api.getSystemMessages
      .mockResolvedValueOnce(ok({ items: [msg(1), security], next_before: null }))
      .mockResolvedValueOnce(ok({ items: [security], next_before: null }));
    await store().loadSystem();
    api.clearSystemMessages.mockResolvedValue(ok({}));
    expect(await store().clearSystem()).toBe(true);
    expect(ids()).toEqual([9]);

    api.clearSystemMessages.mockResolvedValue(fail(500));
    expect(await store().clearSystem()).toBe(false);
    expect(ids()).toEqual([9]);
  });
});

describe('addresses', () => {
  it('a screen opened from a tab is a sub-screen of Messages', () => {
    expect(isTopLevelScreen('/en/messages', 'en')).toBe(true);
    expect(isTopLevelScreen('/en/messages/system/n1', 'en')).toBe(false);
    expect(resolveTopLevelDestination('/en/messages/system/n1', 'en')).toBe('messages');
  });

  it('`/guide/<name>` is an article of the China site, in Chinese whatever the app\'s language', () => {
    expect(systemMessageDestination('en', '/guide/kaoyan-kouyu')).toBe('/zh/guide/kaoyan-kouyu');
    for (const link of ['/guide', '/guide/', '/guide/a/b', '/guide/../x', '/guide/A', '//guide/a']) {
      expect(systemMessageDestination('en', link)).toBeNull();
    }
  });

  it('`/billing` is a destination; an unknown path is none', () => {
    expect(systemMessageDestination('en', '/billing')).toBe('/en/subscription?return=messages');
    expect(subscriptionHref('en', { fromMessages: true })).toBe('/en/subscription?return=messages');
    expect(systemMessageDestination('en', '/reports/1')).toBeNull();
    expect(systemMessageDestination('en', 'https://example.com')).toBeNull();
    expect(systemMessageDestination('en', null)).toBeNull();
  });
});

describe('when a row arrived', () => {
  const now = new Date(2026, 11, 5, 15, 0);
  const at = (y: number, m: number, d: number, h = 9) => new Date(y, m, d, h, 30).toISOString();
  it('the time today, the weekday within the last seven days, otherwise the date', () => {
    expect(formatRowTime(at(2026, 11, 5), 'en-GB', now)).toBe('09:30');
    expect(formatRowTime(at(2026, 11, 4, 23), 'en-GB', now)).toBe('Fri');
    expect(formatRowTime(at(2026, 10, 29), 'en-GB', now)).toBe('Sun');
    // Seven days back is a Saturday, as today is: the date, not the weekday.
    expect(formatRowTime(at(2026, 10, 28), 'en-GB', now)).toBe('28 Nov 2026');
    expect(formatRowTime('not a date', 'en-GB', now)).toBe('');
  });
});
