/**
 * @vitest-environment jsdom
 *
 * KAZI-1603 (kazispace-ui D62, `docs/patterns/messages.md`): Messages has three tabs, System · Feedback ·
 * Community; the System tab in full; the unread dots; and what shows while Messages is switched off.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getMessagesSummary: vi.fn(),
  getSystemMessages: vi.fn(),
  markSystemMessagesRead: vi.fn(),
  deleteSystemMessage: vi.fn(),
  clearSystemMessages: vi.fn(),
  getFaq: vi.fn(),
  getFeedbackList: vi.fn(),
  getCommunityReminders: vi.fn(),
  getMyGroups: vi.fn(),
  getGroupRequests: vi.fn(),
  getCommunityProfile: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const auth = vi.hoisted(() => ({ ready: true, authenticated: true }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    values ? `${ns}.${key}(${Object.values(values).join(',')})` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/en/messages' }));
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: React.ReactNode; prefetch?: boolean }) => (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        event.preventDefault();
        (rest as { onClick?: (e: unknown) => void }).onClick?.(event);
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => auth }));
vi.mock('@/lib/messages/api', async (orig) => ({ ...(await orig<typeof import('@/lib/messages/api')>()), ...api }));

import { MessagesPage } from '@/components/destinations/messages-page';
import { MessagesSummarySync } from '@/components/messages/messages-summary-sync';
import { SystemMessageScreen } from '@/components/messages/system-message-screen';
import { BottomTabBar } from '@/components/navigation/bottom-tab-bar';
import SystemMessagePage from '@/app/[locale]/(workspace)/messages/system/[id]/page';
import { MESSAGES_TAB_STORAGE_KEY, messageIdOf } from '@/lib/messages/routes';
import { useCommunityStore } from '@/lib/messages/community-store';
import { useFeedbackStore } from '@/lib/messages/feedback-store';
import { useMessagesStore } from '@/lib/messages/store';
import { useAuthStore, useUIStore } from '@/lib/store';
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
const page = (items: SystemMessage[], next: number | null = null) => ok({ items, next_before: next });

let container: HTMLDivElement;
let root: Root;
const q = (testId: string) => container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const all = (testId: string) => Array.from(container.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
const settle = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};
const render = async (node: React.ReactNode) => {
  act(() => root.render(node));
  await settle();
};
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  act(() => el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
  await settle();
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(api)) fn.mockReset();
  router.push.mockReset();
  router.replace.mockReset();
  auth.ready = true;
  auth.authenticated = true;
  api.getMessagesSummary.mockResolvedValue(ok(summary()));
  api.getSystemMessages.mockResolvedValue(page([]));
  api.getFaq.mockResolvedValue(ok({ items: [] }));
  api.getFeedbackList.mockResolvedValue(ok({ items: [], next_before: null }));
  api.markSystemMessagesRead.mockResolvedValue({ success: true, status: 204 });
  api.getCommunityReminders.mockResolvedValue(page([]));
  api.getMyGroups.mockResolvedValue(ok({ items: [] }));
  api.getGroupRequests.mockResolvedValue(ok({ items: [] }));
  api.getCommunityProfile.mockResolvedValue({ success: false, status: 500 });
  window.localStorage.clear();
  useMessagesStore.getState().reset();
  useFeedbackStore.getState().reset();
  useCommunityStore.getState().reset();
  useUIStore.setState({ toast: null, isTelegramMiniApp: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the three tabs', () => {
  it('System · Feedback · Community, System selected the first time', async () => {
    await render(<MessagesPage locale="en" />);
    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    expect(tabs.map((el) => el.textContent)).toEqual(['messages.tab.system', 'messages.tab.feedback', 'messages.tab.community']);
    expect(tabs.map((el) => el.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(container.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('messages.tabs');
    expect(q('messages-panel-system')?.hidden).toBe(false);
    expect(q('messages-panel-feedback')?.hidden).toBe(true);
    // Each tab names its panel and each panel its tab.
    for (const tab of tabs) {
      const panel = container.querySelector(`#${tab.getAttribute('aria-controls')}`);
      expect(panel?.getAttribute('aria-labelledby')).toBe(tab.id);
    }
  });

  it('opens on the tab used last, and remembers a change', async () => {
    window.localStorage.setItem(MESSAGES_TAB_STORAGE_KEY, 'community');
    await render(<MessagesPage locale="en" />);
    expect(q('messages-tab-community')?.getAttribute('aria-selected')).toBe('true');
    await click(q('messages-tab-feedback'));
    expect(q('messages-tab-feedback')?.getAttribute('aria-selected')).toBe('true');
    expect(window.localStorage.getItem(MESSAGES_TAB_STORAGE_KEY)).toBe('feedback');
  });

  it('the arrow keys move between tabs; only the selected tab is in the Tab order', async () => {
    await render(<MessagesPage locale="en" />);
    const press = (key: string) =>
      act(() => {
        (document.activeElement ?? q('messages-tab-system'))!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      });
    q('messages-tab-system')!.focus();
    press('ArrowRight');
    expect(q('messages-tab-feedback')?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(q('messages-tab-feedback'));
    press('ArrowLeft');
    press('ArrowLeft');
    expect(q('messages-tab-community')?.getAttribute('aria-selected')).toBe('true');
    expect(['system', 'feedback', 'community'].map((id) => q(`messages-tab-${id}`)?.tabIndex)).toEqual([-1, -1, 0]);
  });

  it('each tab has its own dot, named in words; Community also follows the popular-post signal', async () => {
    api.getMessagesSummary.mockResolvedValue(ok(summary(2, 0, 0, true)));
    await render(<MessagesPage locale="en" />);
    expect(q('messages-tab-dot-system')).toBeTruthy();
    expect(q('messages-tab-dot-feedback')).toBeNull();
    expect(q('messages-tab-dot-community')).toBeTruthy();
    expect(q('messages-tab-system')?.getAttribute('aria-label')).toBe('messages.tabUnread(messages.tab.system)');
    expect(q('messages-tab-feedback')?.getAttribute('aria-label')).toBeNull();
  });

  it('Feedback and Community show their sections, each with a heading and its empty line', async () => {
    await render(<MessagesPage locale="en" />);
    // Feedback asks for its lists when its tab is shown, not while System is in front.
    expect(api.getFaq).not.toHaveBeenCalled();
    await click(q('messages-tab-feedback'));
    expect(api.getFaq).toHaveBeenCalledTimes(1);
    expect(api.getFeedbackList).toHaveBeenCalledTimes(1);
    const sections = (panel: string) =>
      Array.from(q(panel)!.querySelectorAll('section')).map((el) => [
        el.querySelector('h2')?.textContent,
        el.querySelector('p')?.textContent,
        el.getAttribute('aria-labelledby') === el.querySelector('h2')?.id,
      ]);
    expect(sections('messages-panel-feedback')).toEqual([
      ['messages.feedback.form.title', 'messages.feedback.form.counter(0,2000)', true],
      ['messages.feedback.faq', 'messages.feedback.faqEmpty', true],
      ['messages.feedback.mine', 'messages.feedback.mineEmpty', true],
    ]);
    // Community asks for its lists when its tab is shown, too.
    expect(api.getMyGroups).not.toHaveBeenCalled();
    await click(q('messages-tab-community'));
    expect(api.getCommunityReminders).toHaveBeenCalledTimes(1);
    expect(api.getMyGroups).toHaveBeenCalledTimes(1);
    expect(sections('messages-panel-community')).toEqual([
      ['messages.community.reminders', 'messages.community.remindersEmpty', true],
      ['messages.community.boards', 'messages.community.boardsEmpty', true],
      ['messages.community.groups', 'messages.community.groupsEmpty', true],
    ]);
    // Public boards do not exist yet: nothing to tap there. The other sections' rows are in
    // kazi-1603-community.test.tsx, Feedback's in kazi-1603-feedback.test.tsx.
    expect(q('messages-community-boards')?.querySelector('a, button')).toBeNull();
  });
});

describe('Messages switched off on the server', () => {
  it('a 404 from the summary: every tab shows its empty lines, with no dot and no error', async () => {
    // Opened straight at its address, the summary and the list are asked for together: both answer 404.
    api.getMessagesSummary.mockResolvedValue(fail(404, 'REGION_ACCOUNT_NOT_FOUND'));
    api.getSystemMessages.mockResolvedValue(fail(404, 'REGION_ACCOUNT_NOT_FOUND'));
    await render(<MessagesPage locale="en" />);
    expect(q('messages-system-empty')?.textContent).toBe('messages.system.empty');
    expect(q('messages-system-error')).toBeNull();
    expect(container.querySelector('[data-testid^="messages-tab-dot-"]')).toBeNull();
    expect(useUIStore.getState().toast).toBeNull();
  });

  it('once the app knows Messages is off (the summary at start), opening Messages asks for no list', async () => {
    api.getMessagesSummary.mockResolvedValue(fail(404));
    await act(async () => {
      await useMessagesStore.getState().refreshSummary();
    });
    await render(<MessagesPage locale="en" />);
    expect(q('messages-system-empty')).toBeTruthy();
    expect(api.getSystemMessages).not.toHaveBeenCalled();
    // Feedback: its empty lines, no Send feedback form, and nothing asked for.
    expect(q('messages-feedback-new')).toBeNull();
    expect(q('messages-panel-feedback')?.textContent).toContain('messages.feedback.faqEmpty');
    expect(q('messages-panel-feedback')?.textContent).toContain('messages.feedback.mineEmpty');
    expect(api.getFaq).not.toHaveBeenCalled();
    expect(api.getFeedbackList).not.toHaveBeenCalled();
  });

  it('the summary failing any other way: no dots, and the list still loads', async () => {
    api.getMessagesSummary.mockResolvedValue(fail(500));
    api.getSystemMessages.mockResolvedValue(page([msg(1)]));
    await render(<MessagesPage locale="en" />);
    expect(container.querySelector('[data-testid^="messages-tab-dot-"]')).toBeNull();
    expect(all('messages-system-row')).toHaveLength(1);
  });
});

describe('the System tab', () => {
  it('skeleton rows while loading, then the empty line', async () => {
    let answer: (v: unknown) => void = () => {};
    api.getSystemMessages.mockReturnValue(new Promise((r) => (answer = r)));
    await render(<MessagesPage locale="en" />);
    expect(q('messages-system-loading')?.getAttribute('aria-busy')).toBe('true');
    answer(page([]));
    await settle();
    expect(q('messages-system-empty')?.textContent).toBe('messages.system.empty');
    expect(q('messages-system-mark-all')).toBeNull();
    expect(q('messages-system-clear')).toBeNull();
  });

  it('a list that cannot be read: Try again, there', async () => {
    api.getSystemMessages.mockResolvedValueOnce(fail(500)).mockResolvedValueOnce(page([msg(1)]));
    await render(<MessagesPage locale="en" />);
    await click(q('messages-system-error')?.querySelector('button'));
    expect(all('messages-system-row')).toHaveLength(1);
  });

  it('a row: the kind as the icon\'s name, the title, the text, a dot and "Unread" while unread', async () => {
    api.getSystemMessages.mockResolvedValue(
      page([msg(1, { category: 'reward' }), msg(2, { read: true, body: null, category: 'something-new' })])
    );
    await render(<MessagesPage locale="en" />);
    const [a, b] = all('messages-system-row');
    expect(a.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('messages.system.kind.reward');
    expect(a.textContent).toContain('title 1');
    expect(a.textContent).toContain('body 1');
    expect(a.querySelector('[data-testid="messages-system-row-dot"]')).toBeTruthy();
    expect(a.querySelector('.sr-only')?.textContent).toBe('messages.unread');
    expect(a.querySelector('a')?.textContent?.startsWith('messages.unread')).toBe(true);
    // Read: no dot. A kind this app does not know is drawn as an announcement.
    expect(b.querySelector('[data-testid="messages-system-row-dot"]')).toBeNull();
    expect(b.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('messages.system.kind.announcement');
  });

  it('a tap marks the row read at once and opens the message; `/billing` opens the plan page instead', async () => {
    api.getSystemMessages.mockResolvedValue(
      page([msg(1), msg(2, { category: 'account', link: '/billing' }), msg(3, { link: '/somewhere/new' })])
    );
    await render(<MessagesPage locale="en" />);
    const links = all('messages-system-row').map((row) => row.querySelector('a')!);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/en/messages/system/1',
      '/en/subscription?return=messages',
      // A destination this app does not know: the message itself.
      '/en/messages/system/3',
    ]);
    await click(links[1]);
    expect(api.markSystemMessagesRead).toHaveBeenCalledWith({ ids: [2] });
    expect(all('messages-system-row')[1].getAttribute('data-read')).toBe('true');
  });

  it('Mark all as read shows while a row is unread, and goes once none is', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(1), msg(2)]));
    await render(<MessagesPage locale="en" />);
    await click(q('messages-system-mark-all'));
    expect(api.markSystemMessagesRead).toHaveBeenCalledWith({ all: true });
    expect(container.querySelector('[data-testid="messages-system-row-dot"]')).toBeNull();
    expect(q('messages-system-mark-all')).toBeNull();
  });

  it('a message that cannot be deleted has no More button; Delete removes the row with no dialog', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(9, { category: 'security', deletable: false }), msg(1)]));
    api.deleteSystemMessage.mockResolvedValue({ success: true, status: 204 });
    await render(<MessagesPage locale="en" />);
    const [security, plain] = all('messages-system-row');
    expect(security.querySelector('button')).toBeNull();
    const more = plain.querySelector<HTMLElement>('[data-testid="messages-system-row-more"]')!;
    expect(more.getAttribute('aria-label')).toBe('messages.system.more');
    await click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    await click(q('messages-system-row-delete'));
    expect(api.deleteSystemMessage).toHaveBeenCalledWith(1);
    expect(document.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
    expect(all('messages-system-row')).toHaveLength(1);
  });

  it('a delete the server refuses: the row comes back, with a toast', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(1), msg(2)]));
    api.deleteSystemMessage.mockResolvedValue(fail(409, 'mc_security_not_deletable'));
    await render(<MessagesPage locale="en" />);
    await click(all('messages-system-row-more')[0]);
    await click(q('messages-system-row-delete'));
    expect(all('messages-system-row').map((row) => row.textContent?.includes('title 1'))).toEqual([true, false]);
    expect(useUIStore.getState().toast).toEqual({ message: 'states.retry', type: 'error' });
  });

  it('Clear all asks first; on yes the list shows what the server kept', async () => {
    const security = msg(9, { category: 'security', deletable: false });
    api.getSystemMessages.mockResolvedValueOnce(page([msg(1), security])).mockResolvedValue(page([security]));
    api.clearSystemMessages.mockResolvedValue(ok({}));
    await render(<MessagesPage locale="en" />);
    await click(q('messages-system-clear'));
    expect(api.clearSystemMessages).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('messages.system.clearTitle');
    expect(document.body.textContent).toContain('messages.system.clearBody');
    const yes = Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent === 'messages.system.clearYes');
    await click(yes);
    expect(api.clearSystemMessages).toHaveBeenCalledTimes(1);
    expect(all('messages-system-row')).toHaveLength(1);
    // Only Account security is left: nothing more to clear.
    expect(q('messages-system-clear')).toBeNull();
  });

  it('with only a read Account security message, neither action is offered', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(9, { category: 'security', deletable: false, read: true })]));
    await render(<MessagesPage locale="en" />);
    expect(q('messages-system-clear')).toBeNull();
    expect(q('messages-system-mark-all')).toBeNull();
  });

  it('a later page that fails shows Try again under the rows already shown', async () => {
    api.getSystemMessages
      .mockResolvedValueOnce(page([msg(1)], 77))
      .mockResolvedValueOnce(fail(500))
      .mockResolvedValueOnce(page([msg(2)]));
    await render(<MessagesPage locale="en" />);
    await act(async () => {
      await useMessagesStore.getState().loadMoreSystem();
    });
    expect(all('messages-system-row')).toHaveLength(1);
    await click(q('messages-system-more-retry'));
    expect(api.getSystemMessages).toHaveBeenLastCalledWith(77);
    expect(all('messages-system-row')).toHaveLength(2);
    expect(q('messages-system-more')).toBeNull();
  });
});

describe('a system message', () => {
  it('is drawn from the row the list holds: kind, title, text with its line breaks, back to Messages', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(1, { body: 'one\ntwo <b>x</b> https://example.com' })]));
    await act(async () => {
      await useMessagesStore.getState().loadSystem();
    });
    api.getSystemMessages.mockClear();
    await render(<SystemMessageScreen locale="en" id={1} />);
    expect(api.getSystemMessages).not.toHaveBeenCalled();
    expect(container.querySelector('h1')?.textContent).toBe('messages.system.kind.learning');
    expect(container.querySelector('h2')?.textContent).toBe('title 1');
    const body = container.querySelector('article p')!;
    expect(body.textContent).toBe('one\ntwo <b>x</b> https://example.com');
    expect(body.className).toContain('whitespace-pre-wrap');
    // Plain text: no markup is rendered and nothing in it is a link.
    expect(body.querySelector('b, a')).toBeNull();
    const back = container.querySelector('a')!;
    expect(back.getAttribute('href')).toBe('/en/messages');
    expect(back.getAttribute('aria-label')).toBe('nav.backTo(nav.messages)');
    // Opened at its own address, it is read here.
    expect(api.markSystemMessagesRead).toHaveBeenCalledWith({ ids: [1] });
  });

  it('opened with no list held, the list is read first; a message not in it sends the app back to Messages', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(1)]));
    await render(<SystemMessageScreen locale="en" id={404} />);
    expect(api.getSystemMessages).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
  });

  // #358 R1 (P1): the server's ids are integers and the address carries text. Compared as they came,
  // `42 === "42"` is false, and the message opened at its own address was never found.
  it('opened at its own address: the id in the address finds the row, whose id is a number', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(42)]));
    await render(<SystemMessagePage params={{ locale: 'en', id: '42' }} />);
    expect(container.querySelector('h2')?.textContent).toBe('title 42');
    expect(router.replace).not.toHaveBeenCalled();
    expect(api.markSystemMessagesRead).toHaveBeenCalledWith({ ids: [42] });
    api.deleteSystemMessage.mockResolvedValue({ success: true, status: 204 });
    await click(q('system-message-delete'));
    expect(api.deleteSystemMessage).toHaveBeenCalledWith(42);
  });

  it('an address whose id is not a whole number names no message: back to Messages, and nothing is asked for', async () => {
    expect(['42', '7', 'abc', '4x', '-1', '0', '1.5', '', '1e3'].map(messageIdOf)).toEqual([
      42, 7, null, null, null, null, null, null, null,
    ]);
    await render(<SystemMessagePage params={{ locale: 'en', id: 'abc' }} />);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
    expect(api.getSystemMessages).not.toHaveBeenCalled();
  });

  it('Delete goes back to the list at once; a message that cannot be deleted has no Delete', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(1), msg(9, { category: 'security', deletable: false })]));
    api.deleteSystemMessage.mockResolvedValue({ success: true, status: 204 });
    await render(<SystemMessageScreen locale="en" id={9} />);
    expect(q('system-message-delete')).toBeNull();
    await render(<SystemMessageScreen locale="en" id={1} />);
    await click(q('system-message-delete'));
    expect(api.deleteSystemMessage).toHaveBeenCalledWith(1);
    expect(router.push).toHaveBeenCalledWith('/en/messages');
    expect(useMessagesStore.getState().system.items.map((m) => m.id)).toEqual([9]);
  });
});

describe("the navigation item's dot", () => {
  const signIn = () =>
    useAuthStore.setState({ user: { id: 'u1' } as never, isLoggedIn: true, authReady: true } as never);

  it('shows while the three counts add up to more than zero, and is named in words', async () => {
    signIn();
    api.getMessagesSummary.mockResolvedValue(ok(summary(0, 1, 0)));
    await render(
      <>
        <MessagesSummarySync />
        <BottomTabBar locale="en" />
      </>
    );
    expect(q('tab-bar-messages-dot')).toBeTruthy();
    const item = q('tab-bar-messages-dot')!.closest('a')!;
    expect(item.getAttribute('aria-label')).toBe('nav.messagesUnread');
  });

  it('the popular-post signal alone does not light it; nor does a server with Messages switched off', async () => {
    signIn();
    api.getMessagesSummary.mockResolvedValue(ok(summary(0, 0, 0, true)));
    await render(
      <>
        <MessagesSummarySync />
        <BottomTabBar locale="en" />
      </>
    );
    expect(q('tab-bar-messages-dot')).toBeNull();
    api.getMessagesSummary.mockResolvedValue(fail(404));
    await act(async () => {
      await useMessagesStore.getState().refreshSummary();
    });
    expect(q('tab-bar-messages-dot')).toBeNull();
    expect(container.querySelector('a[aria-label]')).toBeNull();
  });

  it('is asked for again when the app comes back to the foreground, and never without a signed-in user', async () => {
    signIn();
    await render(<MessagesSummarySync />);
    expect(api.getMessagesSummary).toHaveBeenCalledTimes(1);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await settle();
    expect(api.getMessagesSummary).toHaveBeenCalledTimes(2);

    api.getMessagesSummary.mockClear();
    auth.authenticated = false;
    await render(<MessagesSummarySync key="signed-out" />);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await settle();
    expect(api.getMessagesSummary).not.toHaveBeenCalled();
    // Signing out drops what was held.
    expect(useMessagesStore.getState().summary).toBeNull();
  });
});

describe('copy', () => {
  it('every key these screens use is in every locale', async () => {
    const keys = [
      'tabs', 'tab.system', 'tab.feedback', 'tab.community', 'tabUnread', 'markAllRead', 'unread',
      'system.empty', 'system.more', 'system.delete', 'system.clear', 'system.clearTitle', 'system.clearBody',
      'system.clearYes', 'system.clearNo',
      ...['learning', 'reward', 'activity', 'announcement', 'security', 'account'].map((k) => `system.kind.${k}`),
      'feedback.faq', 'feedback.faqEmpty', 'feedback.mine', 'feedback.mineEmpty',
      'community.reminders', 'community.remindersEmpty', 'community.boards', 'community.boardsEmpty',
      'community.groups', 'community.groupsEmpty',
    ];
    for (const locale of ['en', 'ru', 'kk', 'uz', 'zh']) {
      const messages = (await import(`@/lib/i18n/${locale}.json`)).default as Record<string, unknown>;
      for (const key of keys) {
        const value = key.split('.').reduce<unknown>((node, k) => (node as Record<string, unknown>)?.[k], messages.messages);
        expect(typeof value === 'string' && value.length > 0, `${locale} messages.${key}`).toBe(true);
      }
      expect((messages.nav as Record<string, string>).messagesUnread, `${locale} nav.messagesUnread`).toBeTruthy();
    }
  });
});
