/**
 * @vitest-environment jsdom
 *
 * KAZI-1617: Messages looks like the rest of the app. Its lists are groups of list rows (kazispace-ui List row:
 * "Rows sit in a group with radius `radius.lg` and a 1px outline"; messages.md: "A row is a list row"), its
 * section titles are in the secondary colour as on Me (Section header), and on a wide screen its tab row lines
 * up with the column below it. The setup is kazi-1603-messages.test.tsx's.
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
import { useCommunityStore } from '@/lib/messages/community-store';
import { useFeedbackStore } from '@/lib/messages/feedback-store';
import { useMessagesStore } from '@/lib/messages/store';
import { useUIStore } from '@/lib/store';
import { LIST_GROUP, SECTION_TITLE } from '@/components/messages/list-group';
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


const classes = (el: Element | null | undefined) => new Set((el?.getAttribute('class') ?? '').split(/\s+/));
const hasAll = (el: Element | null | undefined, wanted: string) => {
  const have = classes(el);
  return wanted.split(/\s+/).every((c) => have.has(c));
};

describe('Messages looks like the rest of the app (KAZI-1617)', () => {
  it('System: the rows sit in one outlined group, each row 56px with 16px either side', async () => {
    api.getSystemMessages.mockResolvedValue(page([msg(1), msg(2, { read: true })]));
    await render(<MessagesPage locale="en" />);
    const rows = all('messages-system-row');
    expect(rows).toHaveLength(2);
    const list = rows[0].closest('ul');
    expect(hasAll(list, LIST_GROUP)).toBe(true);
    expect(list?.contains(rows[1])).toBe(true);
    const link = rows[0].querySelector('a');
    expect(hasAll(link, 'min-h-14 pl-4')).toBe(true);
  });

  it('Feedback: section titles are in the secondary colour, as on Me; my feedback is a group of rows', async () => {
    api.getFeedbackList.mockResolvedValue(
      ok({
        items: [{ id: 8, category: 'question', subject: 'first', status: 'open', unread: false, last_message_at: '2026-12-06T12:00:00Z', created_at: '2026-12-06T12:00:00Z', closed_at: null }],
        next_before: null,
      })
    );
    await render(<MessagesPage locale="en" />);
    await click(q('messages-tab-feedback'));
    const titles = Array.from(q('messages-panel-feedback')!.querySelectorAll('section > h2'));
    expect(titles).toHaveLength(2);
    for (const h of titles) {
      expect(hasAll(h, SECTION_TITLE)).toBe(true);
      expect(classes(h).has('text-workspace-text')).toBe(false);
    }
    const row = q('feedback-mine-row');
    expect(hasAll(row?.closest('ul'), LIST_GROUP)).toBe(true);
    expect(hasAll(row, 'min-h-14 px-4')).toBe(true);
  });

  it('Community: its titles are secondary, and Find a group, Saved and Community name are one group', async () => {
    await render(<MessagesPage locale="en" />);
    await click(q('messages-tab-community'));
    for (const id of ['messages-community-reminders', 'messages-community-boards', 'messages-community-groups']) {
      expect(hasAll(container.querySelector(`#${id}`), SECTION_TITLE)).toBe(true);
    }
    const group = q('community-group-find')?.closest('ul');
    expect(hasAll(group, LIST_GROUP)).toBe(true);
    expect(group?.contains(q('community-saved-row'))).toBe(true);
    expect(group?.contains(q('community-name-row'))).toBe(true);
    // The empty line above the group keeps its distance from it.
    expect(classes(group?.previousElementSibling).has('mb-3')).toBe(true);
  });

  it('the tabs line up with the column below them', async () => {
    await render(<MessagesPage locale="en" />);
    // KAZI-1618 (Messages 0.9) put the tabs on a track; the track sits in the same column as the rows below.
    // ❌ Former (KAZI-1617): the tablist itself was `max-w-content md:px-4`, full width on a phone.
    const column = container.querySelector('[role="tablist"]')?.parentElement;
    expect(hasAll(column, 'mx-auto w-full max-w-content px-4')).toBe(true);
  });

  it('an empty section is one row in a group: its icon, then its empty line (messages.md, States)', async () => {
    await render(<MessagesPage locale="en" />);
    const empty = q('messages-system-empty');
    expect(empty?.hasAttribute('data-empty-line')).toBe(true);
    expect(empty?.querySelector('svg')).toBeTruthy();
    expect(empty?.textContent).toBe('messages.system.empty');
    expect(hasAll(empty, 'rounded-lg border border-workspace-border bg-workspace-panel')).toBe(true);
    await click(q('messages-tab-feedback'));
    await click(q('messages-tab-community'));
    for (const panel of ['messages-panel-feedback', 'messages-panel-community']) {
      const lines = Array.from(q(panel)!.querySelectorAll('section p'));
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(line.hasAttribute('data-empty-line')).toBe(true);
        expect(line.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
      }
    }
  });

  it("Community's three entry rows carry an icon, as Me's rows do", async () => {
    await render(<MessagesPage locale="en" />);
    await click(q('messages-tab-community'));
    for (const id of ['community-group-find', 'community-saved-row', 'community-name-row']) {
      const icon = q(id)?.firstElementChild;
      expect(icon?.tagName.toLowerCase()).toBe('svg');
      expect(hasAll(icon, 'h-6 w-6 text-workspace-secondary')).toBe(true);
    }
  });
});
