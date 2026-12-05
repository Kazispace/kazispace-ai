/**
 * @vitest-environment jsdom
 *
 * KAZI-1603 (kazispace-ui `docs/patterns/messages.md`, Community in full), the reading part: Replies and
 * notices, the Groups section, the community name, finding a group, a group's home with joining and leaving,
 * asking for a new group, a group's posts and a post with its comments.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getMessagesSummary: vi.fn(),
  getCommunityReminders: vi.fn(),
  markCommunityRead: vi.fn(),
  getCommunityProfile: vi.fn(),
  putCommunityName: vi.fn(),
  getMyGroups: vi.fn(),
  getGroupRequests: vi.fn(),
  searchGroups: vi.fn(),
  getGroup: vi.fn(),
  joinGroup: vi.fn(),
  leaveGroup: vi.fn(),
  requestGroup: vi.fn(),
  getGroupPosts: vi.fn(),
  getPost: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    values ? `${ns}.${key}(${Object.values(values).join(',')})` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/en/messages' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; onClick?: (e: unknown) => void }) => (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        event.preventDefault();
        rest.onClick?.(event);
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/messages/api', async (orig) => ({ ...(await orig<typeof import('@/lib/messages/api')>()), ...api }));

import CommunityRemindersPage from '@/app/[locale]/(workspace)/messages/community/notifications/page';
import GroupHomePage from '@/app/[locale]/(workspace)/messages/community/groups/[id]/page';
import GroupRequestPage from '@/app/[locale]/(workspace)/messages/community/groups/new/page';
import GroupFindPage from '@/app/[locale]/(workspace)/messages/community/groups/page';
import PostPage from '@/app/[locale]/(workspace)/messages/community/posts/[id]/page';
import { avatarHue } from '@/components/messages/community-parts';
import { CommunityTab } from '@/components/messages/community-tab';
import { GROUP_SEARCH_WAIT_MS } from '@/components/messages/group-find';
import { useCommunityStore } from '@/lib/messages/community-store';
import { MESSAGES_TAB_STORAGE_KEY, communityReminderDestination } from '@/lib/messages/routes';
import { useMessagesStore } from '@/lib/messages/store';
import { isTopLevelScreen } from '@/lib/top-level-nav';
import { useUIStore } from '@/lib/store';
import type {
  CommunityComment,
  CommunityGroup,
  CommunityPost,
  CommunityPostThread,
  CommunityProfile,
  CommunityReminder,
  MessagesSummary,
} from '@/types/messages';

const ok = <T,>(data: T, status = 200) => ({ success: true, data, status });
const fail = (status: number, errorCode?: string, errorDetail?: Record<string, unknown>) => ({ success: false, status, errorCode, errorDetail });
const summary = (community = 0, hot = false): MessagesSummary => ({
  system: { unread: 0 },
  feedback: { unread: 0 },
  community: { unread: community, hot_new: hot },
  total_unread: community,
});
const reminder = (id: number, over: Partial<CommunityReminder> = {}): CommunityReminder => ({
  id,
  category: 'community',
  title: `title ${id}`,
  body: `body ${id}`,
  link: `/messages/community/posts/${id}`,
  read: false,
  deletable: false,
  created_at: '2026-12-01T08:00:00Z',
  ...over,
});
const group = (id: number, over: Partial<CommunityGroup> = {}): CommunityGroup => ({
  id,
  kind: 'university',
  name: `group ${id}`,
  name_en: null,
  country: null,
  region: null,
  intro: `about ${id}`,
  announcement: '',
  join_mode: 'open',
  member_count: 12,
  membership: null,
  ...over,
});
const profile = (over: Partial<CommunityProfile> = {}): CommunityProfile => ({
  nickname: 'Aigerim',
  age_band: 'adult',
  post_kinds: ['question', 'share', 'checkin', 'buddy'],
  can_post: true,
  muted_until: null,
  ...over,
});
const post = (id: number, over: Partial<CommunityPost> = {}): CommunityPost => ({
  id,
  group_id: 7,
  kind: 'question',
  text: `post ${id}`,
  status: 'visible',
  author: { nickname: 'Dana', is_me: false, deleted: false },
  images: [],
  audio: null,
  like_count: 3,
  comment_count: 2,
  hot: false,
  liked: false,
  favorited: false,
  created_at: '2026-12-01T08:00:00Z',
  ...over,
});
const comment = (id: number, over: Partial<CommunityComment> = {}): CommunityComment => ({
  id,
  text: `comment ${id}`,
  status: 'visible',
  author: { nickname: 'Timur', is_me: false, deleted: false },
  reply_to: null,
  created_at: '2026-12-01T09:00:00Z',
  ...over,
});
const thread = (id: number, over: Partial<CommunityPostThread> = {}): CommunityPostThread => ({ ...post(id), comments: [], ...over });
const page = <T,>(items: T[], next: number | null = null) => ok({ items, next_before: next });

let container: HTMLDivElement;
let root: Root;
const q = (testId: string, within: ParentNode = container) => within.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const all = (testId: string, within: ParentNode = container) => Array.from(within.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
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
  act(() => void el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
  await settle();
};
const type = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};
const submit = async (form: Element | null | undefined) => {
  expect(form).toBeTruthy();
  act(() => void form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await settle();
};
const body = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const bodyButton = (label: string) => Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent === label);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(api)) fn.mockReset();
  router.push.mockReset();
  router.replace.mockReset();
  api.getMessagesSummary.mockResolvedValue(ok(summary()));
  api.getCommunityReminders.mockResolvedValue(page([]));
  api.markCommunityRead.mockResolvedValue(ok({ updated: 0 }));
  api.getCommunityProfile.mockResolvedValue(ok(profile()));
  api.getMyGroups.mockResolvedValue(ok({ items: [] }));
  api.getGroupRequests.mockResolvedValue(ok({ items: [] }));
  api.searchGroups.mockResolvedValue(page([]));
  api.getGroupPosts.mockResolvedValue(page([]));
  window.localStorage.clear();
  useMessagesStore.getState().reset();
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

describe('Replies and notices', () => {
  it('a row: title, text, time and a dot with "Unread"; a tap opens the post or the group it is about', async () => {
    api.getCommunityReminders.mockResolvedValue(
      page([reminder(1), reminder(2, { link: '/messages/community/groups/9', read: true }), reminder(3, { link: null })])
    );
    await render(<CommunityTab locale="en" />);
    const rows = all('community-reminder');
    expect(rows.map((r) => r.dataset.read)).toEqual(['false', 'true', 'false']);
    expect(rows[0].textContent).toContain('messages.unread');
    expect(rows[0].textContent).toContain('title 1');
    expect(rows[0].textContent).toContain('body 1');
    expect(q('community-reminder-dot', rows[1])).toBeNull();
    expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('/en/messages/community/posts/1');
    expect(rows[1].querySelector('a')?.getAttribute('href')).toBe('/en/messages/community/groups/9');
    // A request that was not approved has no destination: the row is not a control.
    expect(rows[2].querySelector('a, button')).toBeNull();
  });

  it('only the two app paths are destinations', () => {
    expect(communityReminderDestination('en', '/messages/community/posts/12')).toBe('/en/messages/community/posts/12');
    expect(communityReminderDestination('en', '/messages/community/groups/3')).toBe('/en/messages/community/groups/3');
    for (const link of [null, '', '/billing', '/messages/community/posts/abc', '/messages/community/posts/1/x', 'https://x.test/messages/community/posts/1']) {
      expect(communityReminderDestination('en', link)).toBeNull();
    }
  });

  it('opening a row keeps its dot; Mark all as read clears the dots and asks for the counts again', async () => {
    api.getCommunityReminders.mockResolvedValue(page([reminder(1), reminder(2)]));
    await render(<CommunityTab locale="en" />);
    await click(all('community-reminder')[0].querySelector('a'));
    expect(all('community-reminder-dot')).toHaveLength(2);
    expect(api.markCommunityRead).not.toHaveBeenCalled();

    api.getMessagesSummary.mockClear();
    await click(q('community-reminders-mark-all'));
    expect(api.markCommunityRead).toHaveBeenCalledTimes(1);
    expect(all('community-reminder-dot')).toHaveLength(0);
    expect(q('community-reminders-mark-all')).toBeNull();
    expect(api.getMessagesSummary).toHaveBeenCalled();
  });

  it('Mark all as read that fails puts the dots back and says so', async () => {
    api.getCommunityReminders.mockResolvedValue(page([reminder(1), reminder(2, { read: true })]));
    api.markCommunityRead.mockResolvedValue(fail(500));
    await render(<CommunityTab locale="en" />);
    await click(q('community-reminders-mark-all'));
    expect(all('community-reminder').map((r) => r.dataset.read)).toEqual(['false', 'true']);
    expect(useUIStore.getState().toast?.message).toBe('states.retry');
  });

  it('the tab shows the newest five and See all when there are more; the screen shows them all, 20 at a time', async () => {
    api.getCommunityReminders.mockResolvedValue(page([1, 2, 3, 4, 5, 6].map((i) => reminder(i)), 6));
    await render(<CommunityTab locale="en" />);
    expect(all('community-reminder')).toHaveLength(5);
    expect(q('community-reminders-all')?.getAttribute('href')).toBe('/en/messages/community/notifications');
    act(() => root.unmount());
    root = createRoot(container);

    await render(<CommunityRemindersPage params={{ locale: 'en' }} />);
    expect(all('community-reminder')).toHaveLength(6);
    expect(container.querySelector('h1')?.textContent).toBe('messages.community.reminders');
    api.getCommunityReminders.mockResolvedValue(page([reminder(7)]));
    await act(async () => {
      await useCommunityStore.getState().loadMoreReminders();
    });
    expect(api.getCommunityReminders).toHaveBeenLastCalledWith(6);
    expect(all('community-reminder')).toHaveLength(7);
    expect(q('community-reminders-more')).toBeNull();
  });

  it('five or fewer and no further page: no See all; none: the empty line; a failure: Try again there only', async () => {
    api.getCommunityReminders.mockResolvedValue(page([reminder(1)]));
    await render(<CommunityTab locale="en" />);
    expect(q('community-reminders-all')).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    useCommunityStore.getState().reset();

    api.getCommunityReminders.mockResolvedValue(fail(500));
    await render(<CommunityTab locale="en" />);
    expect(q('community-reminders-error')?.textContent).toBe('states.retry');
    expect(q('messages-community-groups')?.textContent).toContain('messages.community.groupsEmpty');
    api.getCommunityReminders.mockResolvedValue(page([]));
    await click(q('community-reminders-error'));
    expect(q('messages-community-reminders')?.textContent).toContain('messages.community.remindersEmpty');
  });
});

describe('the Groups section', () => {
  it('the user\'s groups with kind and members, "Waiting for approval" on one asked for, then Find a group and Community name', async () => {
    api.getMyGroups.mockResolvedValue(ok({ items: [group(1), group(2, { kind: 'city', membership: 'pending', member_count: 40 })] }));
    await render(<CommunityTab locale="en" />);
    const rows = all('community-group-row');
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(['/en/messages/community/groups/1', '/en/messages/community/groups/2']);
    expect(rows[0].textContent).toContain('group 1');
    expect(rows[0].textContent).toContain('messages.community.group.kind.university · messages.community.group.members(12)');
    expect(q('community-group-row-waiting', rows[0])).toBeNull();
    expect(q('community-group-row-waiting', rows[1])?.textContent).toBe('messages.community.group.waiting');
    expect(q('community-group-find')?.getAttribute('href')).toBe('/en/messages/community/groups');
    expect(q('community-name-row')?.textContent).toContain('messages.community.name.title');
    expect(q('community-name-row')?.textContent).toContain('Aigerim');
    expect(q('messages-community-groups')?.textContent).not.toContain('messages.community.groupsEmpty');
  });

  it('a request for a new group is listed with its status and opens nothing', async () => {
    api.getGroupRequests.mockResolvedValue(
      ok({ items: [{ id: 5, kind: 'city', name: 'Almaty', status: 'pending', created_at: '' }, { id: 4, kind: 'university', name: 'KBTU', status: 'rejected', created_at: '' }] })
    );
    await render(<CommunityTab locale="en" />);
    const rows = all('community-request-row');
    expect(rows.map((r) => r.dataset.status)).toEqual(['pending', 'rejected']);
    expect(rows[0].textContent).toContain('messages.community.request.waiting');
    expect(rows[1].textContent).toContain('messages.community.request.rejected');
    expect(rows[0].querySelector('a, button')).toBeNull();
    expect(q('messages-community-groups')?.textContent).not.toContain('messages.community.groupsEmpty');
  });

  it('no groups: the empty line, and Find a group all the same', async () => {
    await render(<CommunityTab locale="en" />);
    expect(q('messages-community-groups')?.textContent).toContain('messages.community.groupsEmpty');
    expect(q('community-group-find')).toBeTruthy();
  });

  it('the popular-post signal: a dot and a line on the heading for this showing; asking for the groups turns it off', async () => {
    api.getMessagesSummary.mockResolvedValueOnce(ok(summary(0, true))).mockResolvedValue(ok(summary(0, false)));
    await render(<CommunityTab locale="en" />);
    // The summary was read first, then the groups, then the summary again for the tab's dot.
    expect(api.getMessagesSummary).toHaveBeenCalledTimes(2);
    expect(useMessagesStore.getState().summary?.community.hot_new).toBe(false);
    expect(q('community-groups-dot')).toBeTruthy();
    expect(q('community-popular-new')?.textContent).toBe('messages.community.popularNew');

    // Shown anew: the signal is off.
    await act(async () => {
      await useCommunityStore.getState().loadGroups();
    });
    expect(q('community-groups-dot')).toBeNull();
    expect(q('community-popular-new')).toBeNull();
  });

  it('asks for nothing while another tab is in front, or while Messages is switched off', async () => {
    await render(<CommunityTab locale="en" active={false} />);
    expect(api.getMyGroups).not.toHaveBeenCalled();
    act(() => root.unmount());
    root = createRoot(container);

    api.getMessagesSummary.mockResolvedValue(fail(404));
    await act(async () => {
      await useMessagesStore.getState().refreshSummary();
    });
    await render(<CommunityTab locale="en" />);
    expect(api.getMyGroups).not.toHaveBeenCalled();
    expect(api.getCommunityReminders).not.toHaveBeenCalled();
    expect(container.textContent).toContain('messages.community.remindersEmpty');
    expect(container.textContent).toContain('messages.community.groupsEmpty');
    expect(container.querySelector('a, button')).toBeNull();
  });

  it('its screens are sub-screens of Messages', () => {
    for (const path of ['/en/messages/community/notifications', '/en/messages/community/groups', '/en/messages/community/groups/new', '/en/messages/community/groups/3', '/en/messages/community/posts/3']) {
      expect(isTopLevelScreen(path, 'en')).toBe(false);
    }
  });
});

describe('the community name', () => {
  const input = () => body('community-name-input') as HTMLInputElement;
  const openSheet = async () => {
    await render(<CommunityTab locale="en" />);
    await click(q('community-name-row'));
  };

  it('opens with the current name, a title that labels the field, and the hint', async () => {
    await openSheet();
    expect(body('community-name')?.getAttribute('role')).toBe('dialog');
    expect(document.getElementById('community-name-title')?.textContent).toBe('messages.community.name.title');
    expect(input().value).toBe('Aigerim');
    expect(input().getAttribute('aria-labelledby')).toBe('community-name-title');
    expect(body('community-name')?.textContent).toContain('messages.community.name.hint');
  });

  it('under 2 or over 24 characters: says so and sends nothing', async () => {
    await openSheet();
    await type(input(), ' a ');
    await submit(input().form);
    expect(body('community-name-error')?.textContent).toBe('messages.community.name.invalid');
    await type(input(), 'x'.repeat(25));
    await submit(input().form);
    expect(body('community-name-error')?.dataset.error).toBe('invalid');
    expect(api.putCommunityName).not.toHaveBeenCalled();
  });

  it('saves the name with its spaces tidied; the row shows it; the sheet closes', async () => {
    api.putCommunityName.mockResolvedValue(ok(profile({ nickname: 'Dana K' })));
    await openSheet();
    await type(input(), '  Dana   K ');
    await submit(input().form);
    expect(api.putCommunityName).toHaveBeenCalledWith('Dana K');
    expect(body('community-name')).toBeNull();
    expect(q('community-name-row')?.textContent).toContain('Dana K');
  });

  it('a name another user has: "This name is taken", and the sheet stays', async () => {
    api.putCommunityName.mockResolvedValue(fail(409, 'mc_nickname_taken'));
    await openSheet();
    await type(input(), 'Dana');
    await submit(input().form);
    expect(body('community-name-error')?.textContent).toBe('messages.community.name.taken');
    expect(body('community-name')).toBeTruthy();
    await click(bodyButton('common.cancel'));
    expect(body('community-name')).toBeNull();
  });

  it('the avatar colour is worked out from the name alone', () => {
    expect(avatarHue('Dana')).toBe(avatarHue('Dana'));
    expect(avatarHue('Dana')).toBe((68 + 97 + 110 + 97) % 360);
    expect(avatarHue('')).toBe(0);
  });
});

describe('finding a group', () => {
  const searchBox = () => q('group-search') as HTMLInputElement;

  it('lists groups; a filter asks at once for that kind, and a second tap takes it off', async () => {
    api.searchGroups.mockResolvedValue(page([group(1), group(2)]));
    await render(<GroupFindPage params={{ locale: 'en' }} />);
    expect(api.searchGroups).toHaveBeenLastCalledWith({ q: '', kind: null, before: null });
    expect(all('community-group-row')).toHaveLength(2);
    await click(q('group-filter-city'));
    expect(q('group-filter-city')?.getAttribute('aria-pressed')).toBe('true');
    expect(api.searchGroups).toHaveBeenLastCalledWith({ q: '', kind: 'city', before: null });
    await click(q('group-filter-city'));
    expect(api.searchGroups).toHaveBeenLastCalledWith({ q: '', kind: null, before: null });
  });

  it('the search asks after a pause, not on every key', async () => {
    vi.useFakeTimers();
    try {
      act(() => root.render(<GroupFindPage params={{ locale: 'en' }} />));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      api.searchGroups.mockClear();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      for (const value of ['a', 'al', 'alm']) {
        act(() => {
          setter.call(searchBox(), value);
          searchBox().dispatchEvent(new Event('input', { bubbles: true }));
        });
      }
      expect(api.searchGroups).not.toHaveBeenCalled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(GROUP_SEARCH_WAIT_MS);
      });
      expect(api.searchGroups).toHaveBeenCalledTimes(1);
      expect(api.searchGroups).toHaveBeenLastCalledWith({ q: 'alm', kind: null, before: null });
    } finally {
      vi.useRealTimers();
    }
  });

  it('nothing found: the line, and Ask for a new group for an adult only', async () => {
    await render(<GroupFindPage params={{ locale: 'en' }} />);
    expect(q('group-find-none')?.textContent).toContain('messages.community.group.noneFound');
    expect(q('group-request-new')?.getAttribute('href')).toBe('/en/messages/community/groups/new');
    act(() => root.unmount());
    root = createRoot(container);
    useCommunityStore.getState().reset();

    for (const age_band of ['14_17', 'under_14', null] as const) {
      api.getCommunityProfile.mockResolvedValue(ok(profile({ age_band })));
      useCommunityStore.getState().reset();
      await render(<GroupFindPage params={{ locale: 'en' }} />);
      expect(q('group-find-none')).toBeTruthy();
      expect(q('group-request-new')).toBeNull();
      act(() => root.unmount());
      root = createRoot(container);
    }
  });

  it('a search that fails: Try again', async () => {
    api.searchGroups.mockResolvedValue(fail(500));
    await render(<GroupFindPage params={{ locale: 'en' }} />);
    api.searchGroups.mockResolvedValue(page([group(1)]));
    await click(q('group-find-error'));
    expect(all('community-group-row')).toHaveLength(1);
  });
});

describe('a group\'s home', () => {
  const open = async (data: CommunityGroup, id = '7') => {
    api.getGroup.mockResolvedValue(ok(data));
    await render(<GroupHomePage params={{ locale: 'en', id }} />);
  };

  it('name, kind and members, the introduction, and the rules only when there are some', async () => {
    await open(group(7, { announcement: 'Be kind' }));
    expect(api.getGroup).toHaveBeenCalledWith(7);
    expect(container.querySelector('h1')?.textContent).toBe('group 7');
    expect(q('group-meta')?.textContent).toBe('messages.community.group.kind.university · messages.community.group.members(12)');
    expect(q('group-intro')?.textContent).toBe('about 7');
    expect(q('group-rules')?.textContent).toContain('messages.community.group.rules');
    expect(q('group-rules')?.textContent).toContain('Be kind');
    act(() => root.unmount());
    root = createRoot(container);
    await open(group(7));
    expect(q('group-rules')).toBeNull();
  });

  it('the main action follows the user\'s place: Join, Ask to join, waiting; Leave only for a member or one who waits', async () => {
    await open(group(7));
    expect(q('group-join')?.textContent).toBe('messages.community.group.join');
    expect(q('group-more')).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);

    await open(group(7, { join_mode: 'review' }));
    expect(q('group-join')?.textContent).toBe('messages.community.group.ask');
    act(() => root.unmount());
    root = createRoot(container);

    await open(group(7, { membership: 'pending' }));
    expect(q('group-join')).toBeNull();
    expect(q('group-waiting')?.textContent).toBe('messages.community.group.waiting');
    expect(q('group-more')).toBeTruthy();
    act(() => root.unmount());
    root = createRoot(container);

    await open(group(7, { membership: 'active' }));
    expect(q('group-join')).toBeNull();
    expect(q('group-waiting')).toBeNull();
    expect(q('group-more')).toBeTruthy();
  });

  it('Join: the screen shows what the server answers, and the user\'s groups are read again', async () => {
    await open(group(7));
    api.joinGroup.mockResolvedValue(ok(group(7, { membership: 'active', member_count: 13 })));
    await click(q('group-join'));
    expect(api.joinGroup).toHaveBeenCalledWith(7);
    expect(q('group-home')?.dataset.membership).toBe('active');
    expect(q('group-meta')?.textContent).toContain('members(13)');
    expect(api.getMyGroups).toHaveBeenCalled();
  });

  it('already in a group of this kind: a dialog names the other group and opens it; the app leaves nothing', async () => {
    await open(group(7));
    api.joinGroup.mockResolvedValue(fail(409, 'mc_group_limit', { error_code: 'mc_group_limit', group_id: 3, group_name: 'KBTU' }));
    await click(q('group-join'));
    expect(body('group-limit')?.textContent).toContain('messages.community.group.limit(KBTU)');
    expect(body('group-limit-open')?.getAttribute('href')).toBe('/en/messages/community/groups/3');
    expect(body('group-limit-open')?.textContent).toBe('messages.community.group.openOther');
    expect(api.leaveGroup).not.toHaveBeenCalled();
    await click(body('group-limit-close'));
    expect(body('group-limit')).toBeNull();
  });

  it('a refusal that does not name the group: it is taken from the user\'s groups; with none there, no action', async () => {
    await open(group(7, { kind: 'city' }));
    api.joinGroup.mockResolvedValue(fail(409, 'mc_group_limit', { error_code: 'mc_group_limit' }));
    api.getMyGroups.mockResolvedValue(ok({ items: [group(1), group(4, { kind: 'city', name: 'Almaty', membership: 'pending' })] }));
    await click(q('group-join'));
    expect(body('group-limit')?.textContent).toContain('messages.community.group.limit(Almaty)');
    expect(body('group-limit-open')?.getAttribute('href')).toBe('/en/messages/community/groups/4');
    await click(body('group-limit-close'));

    api.getMyGroups.mockResolvedValue(ok({ items: [group(1)] }));
    await click(q('group-join'));
    expect(body('group-limit')?.textContent).toContain('messages.community.group.limitUnnamed');
    expect(body('group-limit-open')).toBeNull();
  });

  it('removed from this group: learnt from the refused tap, and shown in place of the action while the screen stays open', async () => {
    await open(group(7));
    api.joinGroup.mockResolvedValue(fail(403, 'mc_removed'));
    await click(q('group-join'));
    expect(q('group-removed')?.textContent).toBe('messages.community.group.removed');
    expect(q('group-join')).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    await open(group(7));
    expect(q('group-join')).toBeTruthy();
    expect(q('group-removed')).toBeNull();
  });

  it('any other refusal of Join says Try again and changes nothing', async () => {
    await open(group(7));
    api.joinGroup.mockResolvedValue(fail(500));
    await click(q('group-join'));
    expect(useUIStore.getState().toast?.message).toBe('states.retry');
    expect(q('group-join')).toBeTruthy();
  });

  it('Leave group asks first; Cancel leaves nothing; Leave shows what the server answers', async () => {
    await open(group(7, { membership: 'active' }));
    await click(q('group-more'));
    await click(q('group-more-leave'));
    expect(document.body.textContent).toContain('messages.community.group.leaveTitle');
    expect(document.body.textContent).toContain('messages.community.group.leaveBody');
    await click(bodyButton('messages.community.group.leaveNo'));
    expect(api.leaveGroup).not.toHaveBeenCalled();

    api.leaveGroup.mockResolvedValue(ok(group(7, { membership: null, member_count: 11 })));
    await click(q('group-more'));
    await click(q('group-more-leave'));
    await click(bodyButton('messages.community.group.leaveYes'));
    expect(api.leaveGroup).toHaveBeenCalledWith(7);
    expect(q('group-join')).toBeTruthy();
    expect(q('group-more')).toBeNull();
  });

  it('no such group, or an address that names none: back to Messages; a failure: Try again', async () => {
    api.getGroup.mockResolvedValue(fail(404, 'mc_not_found'));
    await render(<GroupHomePage params={{ locale: 'en', id: '7' }} />);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
    act(() => root.unmount());
    root = createRoot(container);
    router.replace.mockReset();
    await render(<GroupHomePage params={{ locale: 'en', id: 'abc' }} />);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
    expect(api.getGroup).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    root = createRoot(container);

    api.getGroup.mockResolvedValue(fail(500));
    await render(<GroupHomePage params={{ locale: 'en', id: '7' }} />);
    api.getGroup.mockResolvedValue(ok(group(7)));
    await click(q('group-home-error'));
    expect(container.querySelector('h1')?.textContent).toBe('group 7');
  });
});

describe('a group\'s posts', () => {
  const open = async () => {
    api.getGroup.mockResolvedValue(ok(group(7, { membership: 'active' })));
    await render(<GroupHomePage params={{ locale: 'en', id: '7' }} />);
  };

  it('a post: author, kind, Popular when the server says so, text, counts; a tap opens it', async () => {
    api.getGroupPosts.mockResolvedValue(page([post(1, { hot: true, kind: 'share' }), post(2)]));
    await open();
    expect(api.getGroupPosts).toHaveBeenLastCalledWith(7, { kind: null, hot: false, q: '', before: null });
    const cards = all('post-card');
    expect(cards).toHaveLength(2);
    expect(q('community-author', cards[0])?.textContent).toBe('Dana');
    expect(q('post-kind', cards[0])?.textContent).toBe('messages.community.post.kind.share');
    expect(q('post-popular', cards[0])?.textContent).toBe('messages.community.post.popular');
    expect(q('post-popular', cards[1])).toBeNull();
    expect(q('post-open', cards[0])?.getAttribute('href')).toBe('/en/messages/community/posts/1');
    expect(q('post-like-count', cards[0])?.textContent).toBe('3');
    expect(q('post-comment-count', cards[0])?.textContent).toBe('2');
  });

  it('an author whose account was deleted is "Deleted account" with a neutral avatar', async () => {
    api.getGroupPosts.mockResolvedValue(page([post(1, { author: { nickname: '', is_me: false, deleted: true } })]));
    await open();
    expect(q('community-author')?.textContent).toBe('messages.community.deletedAccount');
    expect(q('community-avatar')?.getAttribute('style')).toBeNull();
    expect(q('community-avatar')?.textContent).toBe('');
  });

  it('the user\'s own post that others cannot see: its line under it, and no actions', async () => {
    api.getGroupPosts.mockResolvedValue(
      page([post(1, { status: 'pending' }), post(2, { status: 'rejected' }), post(3, { status: 'hidden' }), post(4)])
    );
    await open();
    const cards = all('post-card');
    expect(cards.map((c) => q('community-review', c)?.textContent ?? null)).toEqual([
      'messages.community.review.pending',
      'messages.community.review.rejected',
      'messages.community.review.hidden',
      null,
    ]);
    expect(cards.map((c) => q('post-actions', c) != null)).toEqual([false, false, false, true]);
  });

  it('pictures as thumbnails, or one audio player', async () => {
    api.getGroupPosts.mockResolvedValue(
      page([
        post(1, { images: [{ id: 'a', mime_type: 'image/png', url: 'https://x.test/a' }, { id: 'b', mime_type: 'image/png', url: null }] }),
        post(2, { audio: { id: 'c', mime_type: 'audio/webm', url: 'https://x.test/c' } }),
      ])
    );
    await open();
    const cards = all('post-card');
    expect(all('post-image', cards[0])).toHaveLength(1);
    expect(q('post-image-gone', cards[0])?.textContent).toBe('messages.feedback.thread.imageGone');
    expect(q('post-audio', cards[1])?.getAttribute('src')).toBe('https://x.test/c');
    expect(q('post-audio', cards[1])?.hasAttribute('controls')).toBe(true);
  });

  it('a recording that fails to play makes the list load once more, and only once', async () => {
    api.getGroupPosts.mockResolvedValue(page([post(2, { audio: { id: 'c', mime_type: 'audio/webm', url: 'https://x.test/c' } })]));
    await open();
    expect(api.getGroupPosts).toHaveBeenCalledTimes(1);
    api.getGroupPosts.mockResolvedValue(page([post(2, { audio: { id: 'c', mime_type: 'audio/webm', url: 'https://x.test/c2' } })]));
    act(() => void q('post-audio')!.dispatchEvent(new Event('error')));
    await settle();
    expect(api.getGroupPosts).toHaveBeenCalledTimes(2);
    expect(q('post-audio')?.getAttribute('src')).toBe('https://x.test/c2');
    act(() => void q('post-audio')!.dispatchEvent(new Event('error')));
    await settle();
    expect(api.getGroupPosts).toHaveBeenCalledTimes(2);
  });

  it('the chips: All, Popular, then the kinds; Study partner only for a user who may see it', async () => {
    await open();
    expect(all('post-filters')[0].querySelectorAll('button')).toHaveLength(6);
    expect(q('post-filter-all')?.getAttribute('aria-pressed')).toBe('true');
    await click(q('post-filter-popular'));
    expect(api.getGroupPosts).toHaveBeenLastCalledWith(7, { kind: null, hot: true, q: '', before: null });
    await click(q('post-filter-checkin'));
    expect(api.getGroupPosts).toHaveBeenLastCalledWith(7, { kind: 'checkin', hot: false, q: '', before: null });
    expect(q('posts-none')?.textContent).toBe('messages.community.post.none');
    act(() => root.unmount());
    root = createRoot(container);

    api.getCommunityProfile.mockResolvedValue(ok(profile({ age_band: '14_17', post_kinds: ['question'] })));
    await open();
    expect(q('post-filter-buddy')).toBeNull();
    expect(q('post-filter-share')).toBeTruthy();
  });

  it('the next 20 at the end of the list; a page that fails shows Try again under the posts', async () => {
    // jsdom has no IntersectionObserver: one that reports the end of the list as soon as it is watched.
    class Seen {
      constructor(private cb: (entries: Array<{ isIntersecting: boolean }>) => void) {}
      observe() {
        queueMicrotask(() => this.cb([{ isIntersecting: true }]));
      }
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', Seen);
    try {
      api.getGroupPosts.mockResolvedValueOnce(page([post(5), post(4)], 4)).mockResolvedValueOnce(fail(500));
      await open();
      await settle();
      expect(api.getGroupPosts).toHaveBeenLastCalledWith(7, { kind: null, hot: false, q: '', before: 4 });
      expect(all('post-card')).toHaveLength(2);
      api.getGroupPosts.mockResolvedValue(page([post(4), post(3)]));
      await click(q('posts-more-retry'));
      // A post already listed is not listed twice.
      expect(all('post-card')).toHaveLength(3);
      expect(q('posts-more')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('a post', () => {
  const open = async (data: CommunityPostThread, id = '21') => {
    api.getPost.mockResolvedValue(ok(data));
    api.getGroup.mockResolvedValue(ok(group(7, { name: 'KBTU' })));
    await render(<PostPage params={{ locale: 'en', id }} />);
  };

  it('the post in full and its comments, oldest first, at one level; back goes to its group', async () => {
    await open(thread(21, { comments: [comment(1), comment(2, { reply_to: { id: 1, nickname: 'Timur' } }), comment(3, { reply_to: null })] }));
    expect(api.getPost).toHaveBeenCalledWith(21);
    expect(q('post-text')?.textContent).toBe('post 21');
    const comments = all('post-comment');
    expect(comments.map((c) => c.textContent?.includes('comment'))).toEqual([true, true, true]);
    expect(q('post-comment-reply-to', comments[0])).toBeNull();
    expect(q('post-comment-reply-to', comments[1])?.textContent).toBe('messages.community.comment.replyTo(Timur)');
    // The comment answered is one this user cannot see: a plain comment.
    expect(q('post-comment-reply-to', comments[2])).toBeNull();
    expect(container.querySelector('ol ol')).toBeNull();
    expect(api.getGroup).toHaveBeenCalledWith(7);
    expect(container.querySelector('header a')?.getAttribute('href')).toBe('/en/messages/community/groups/7');
    expect(container.querySelector('header a')?.textContent).toBe('KBTU');
  });

  it('no comments: the line; the user\'s own waiting comment has its line', async () => {
    await open(thread(21));
    expect(q('post-comments-none')?.textContent).toBe('messages.community.comment.none');
    act(() => root.unmount());
    root = createRoot(container);
    await open(thread(21, { comments: [comment(1, { status: 'pending', author: { nickname: 'Aigerim', is_me: true, deleted: false } })] }));
    expect(q('community-review', q('post-comment')!)?.textContent).toBe('messages.community.review.pending');
  });

  it('a picture opens full screen and closes; one that fails to load makes the post load once more, and only once', async () => {
    await open(thread(21, { images: [{ id: 'a', mime_type: 'image/png', url: 'https://x.test/a' }] }));
    const thumb = q('post-image')!;
    expect(thumb.getAttribute('aria-label')).toBe('messages.community.post.openImage');
    await click(thumb);
    expect(q('post-image-viewer')?.querySelector('img')?.getAttribute('src')).toBe('https://x.test/a');
    await click(q('post-image-close'));
    expect(q('post-image-viewer')).toBeNull();

    expect(api.getPost).toHaveBeenCalledTimes(1);
    const img = q('post-image')!.querySelector('img')!;
    act(() => void img.dispatchEvent(new Event('error')));
    await settle();
    act(() => void q('post-image')!.querySelector('img')!.dispatchEvent(new Event('error')));
    await settle();
    expect(api.getPost).toHaveBeenCalledTimes(2);
  });

  it('a post that is gone, or that this user may not see, or an address that names none: says so, with back', async () => {
    api.getPost.mockResolvedValue(fail(404, 'mc_not_found'));
    await render(<PostPage params={{ locale: 'en', id: '21' }} />);
    expect(q('post-gone')?.textContent).toBe('messages.community.post.gone');
    expect(container.querySelector('header a')?.getAttribute('href')).toBe('/en/messages');
    act(() => root.unmount());
    root = createRoot(container);
    await render(<PostPage params={{ locale: 'en', id: 'x' }} />);
    expect(q('post-gone')).toBeTruthy();
    expect(api.getPost).toHaveBeenCalledTimes(1);
  });

  it('a post that cannot be read: Try again', async () => {
    api.getPost.mockResolvedValue(fail(500));
    await render(<PostPage params={{ locale: 'en', id: '21' }} />);
    api.getPost.mockResolvedValue(ok(thread(21)));
    api.getGroup.mockResolvedValue(ok(group(7)));
    await click(q('post-error'));
    expect(q('post-text')?.textContent).toBe('post 21');
  });
});

describe('asking for a new group', () => {
  const fill = async () => {
    await click(q('group-request-kind-city'));
    await type(q('group-request-name') as HTMLInputElement, ' Almaty learners ');
  };
  const refusal = () => q('group-request-refusal');

  it('for adults only: anyone else sees the line and no form', async () => {
    api.getCommunityProfile.mockResolvedValue(ok(profile({ age_band: '14_17' })));
    await render(<GroupRequestPage params={{ locale: 'en' }} />);
    expect(q('group-request-adult-only')?.textContent).toBe('messages.community.request.adultOnly');
    expect(container.querySelector('form')).toBeNull();
  });

  it('every field has a visible label; Send needs a kind and a name; no country is asked for', async () => {
    await render(<GroupRequestPage params={{ locale: 'en' }} />);
    const labels = Array.from(container.querySelectorAll('label > span, legend')).map((el) => el.textContent);
    expect(labels).toEqual([
      'messages.community.request.kind',
      'messages.community.request.name',
      'messages.community.request.nameEn',
      'messages.community.request.region',
      'messages.community.request.intro',
    ]);
    const send = q('group-request-send') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await click(q('group-request-kind-city'));
    expect(send.disabled).toBe(true);
    await type(q('group-request-name') as HTMLInputElement, 'Almaty');
    expect(send.disabled).toBe(false);
  });

  it('sends what was filled in, then returns to the Community tab where the request is listed', async () => {
    api.requestGroup.mockResolvedValue(ok({ id: 9, kind: 'city', name: 'Almaty learners', status: 'pending', created_at: '' }, 201));
    await render(<GroupRequestPage params={{ locale: 'en' }} />);
    await fill();
    await type(q('group-request-region') as HTMLInputElement, 'Almaty');
    await submit(container.querySelector('form'));
    expect(api.requestGroup).toHaveBeenCalledWith({ kind: 'city', name: 'Almaty learners', region: 'Almaty' });
    expect(api.getMyGroups).toHaveBeenCalled();
    expect(window.localStorage.getItem(MESSAGES_TAB_STORAGE_KEY)).toBe('community');
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
  });

  it('the server\'s refusals, each with its own line and what was written kept', async () => {
    await render(<GroupRequestPage params={{ locale: 'en' }} />);
    await fill();
    const cases: Array<[number, string, string, string]> = [
      [409, 'mc_group_request_open', 'oneAtATime', 'messages.community.request.oneAtATime'],
      [409, 'mc_bad_request', 'exists', 'messages.community.request.exists'],
      [403, 'mc_adult_only', 'adultOnly', 'messages.community.request.adultOnly'],
      [500, '', 'other', 'states.retry'],
    ];
    for (const [status, code, kind, text] of cases) {
      api.requestGroup.mockResolvedValue(fail(status, code || undefined));
      await submit(container.querySelector('form'));
      expect(refusal()?.dataset.refusal).toBe(kind);
      expect(refusal()?.textContent).toBe(text);
      expect((q('group-request-name') as HTMLInputElement).value).toBe(' Almaty learners ');
    }
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('already in a group of this kind: the group is named from the user\'s groups, or not at all', async () => {
    await render(<GroupRequestPage params={{ locale: 'en' }} />);
    await fill();
    api.requestGroup.mockResolvedValue(fail(409, 'mc_group_limit', { error_code: 'mc_group_limit' }));
    api.getMyGroups.mockResolvedValue(ok({ items: [group(4, { kind: 'city', name: 'Astana', membership: 'active' })] }));
    await submit(container.querySelector('form'));
    expect(refusal()?.textContent).toBe('messages.community.group.limit(Astana)');
    api.getMyGroups.mockResolvedValue(ok({ items: [] }));
    await submit(container.querySelector('form'));
    expect(refusal()?.textContent).toBe('messages.community.group.limitUnnamed');
  });

  it('muted: says until when, from the profile', async () => {
    await render(<GroupRequestPage params={{ locale: 'en' }} />);
    await fill();
    api.requestGroup.mockResolvedValue(fail(403, 'mc_muted'));
    api.getCommunityProfile.mockResolvedValue(ok(profile({ muted_until: '2026-12-09T10:00:00Z', can_post: false })));
    await submit(container.querySelector('form'));
    expect(refusal()?.dataset.refusal).toBe('muted');
    expect(refusal()?.textContent?.startsWith('messages.community.error.muted(')).toBe(true);
  });

  it('no community name yet: the sheet, then the app sends again', async () => {
    await render(<GroupRequestPage params={{ locale: 'en' }} />);
    await fill();
    api.requestGroup
      .mockResolvedValueOnce(fail(403, 'mc_nickname_required'))
      .mockResolvedValueOnce(ok({ id: 9, kind: 'city', name: 'Almaty learners', status: 'pending', created_at: '' }, 201));
    await submit(container.querySelector('form'));
    expect(body('community-name')).toBeTruthy();
    api.putCommunityName.mockResolvedValue(ok(profile({ nickname: 'Dana' })));
    const input = body('community-name-input') as HTMLInputElement;
    await type(input, 'Dana');
    await submit(input.form);
    expect(api.requestGroup).toHaveBeenCalledTimes(2);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
  });
});

describe('copy', () => {
  it('every key these screens use is in every locale', async () => {
    const keys = [
      'community.reminders', 'community.remindersEmpty', 'community.boards', 'community.boardsEmpty', 'community.groups',
      'community.groupsEmpty', 'community.popularNew', 'markAllRead', 'unread', 'system.more',
      'community.name.title', 'community.name.hint', 'community.name.save', 'community.name.invalid', 'community.name.taken',
      'community.deletedAccount', 'community.group.find', 'community.group.search', 'community.group.kind.university',
      'community.group.kind.city', 'community.group.noneFound', 'community.group.members', 'community.group.rules',
      'community.group.join', 'community.group.ask', 'community.group.waiting', 'community.group.leave',
      'community.group.leaveTitle', 'community.group.leaveBody', 'community.group.leaveYes', 'community.group.leaveNo',
      'community.group.limit', 'community.group.limitUnnamed', 'community.group.removed', 'community.group.openOther',
      'community.request.new', 'community.request.title', 'community.request.send', 'community.request.waiting',
      'community.request.rejected', 'community.request.oneAtATime', 'community.request.exists', 'community.request.adultOnly',
      'community.request.kind', 'community.request.name', 'community.request.nameEn', 'community.request.region',
      'community.request.intro', 'community.post.search', 'community.post.filter.all', 'community.post.filter.popular',
      'community.post.kind.question', 'community.post.kind.share', 'community.post.kind.checkin', 'community.post.kind.buddy',
      'community.post.popular', 'community.post.none', 'community.post.gone', 'community.post.like', 'community.post.comments',
      'community.post.openImage', 'community.comment.replyTo', 'community.comment.none', 'community.review.pending',
      'community.review.rejected', 'community.review.hidden', 'community.error.muted', 'feedback.thread.imageGone',
    ];
    for (const locale of ['en', 'ru', 'kk', 'uz', 'zh']) {
      const file = (await import(`@/lib/i18n/${locale}.json`)).default as Record<string, unknown>;
      const at = (root: unknown, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], root);
      for (const key of keys) expect(typeof at(file.messages, key), `${locale} messages.${key}`).toBe('string');
      for (const key of ['common.seeAll', 'common.cancel', 'common.close', 'states.retry', 'nav.messages']) {
        expect(typeof at(file, key), `${locale} ${key}`).toBe('string');
      }
    }
  });
});
