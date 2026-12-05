/**
 * @vitest-environment jsdom
 *
 * KAZI-1603 (kazispace-ui `docs/patterns/messages.md`, Notification settings in Me): the Notifications row in
 * Me and its sub-screen with four switches.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getMessagesSummary: vi.fn(),
  getNotificationSettings: vi.fn(),
  putNotificationSetting: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    values ? `${ns}.${key}(${Object.values(values).join(',')})` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/en/notifications' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/messages/api', async (orig) => ({ ...(await orig<typeof import('@/lib/messages/api')>()), ...api }));

import { NotificationSettings } from '@/components/messages/notification-settings';
import { NotificationsRow } from '@/components/messages/notifications-row';
import { useMessagesStore } from '@/lib/messages/store';
import { useUIStore } from '@/lib/store';
import { isTopLevelScreen, resolveTopLevelDestination } from '@/lib/top-level-nav';

const ok = <T,>(data: T) => ({ success: true, data, status: 200 });
const fail = (status: number) => ({ success: false, status });
const ALL_ON = { learning: true, reward: true, activity: true, security: true };
const summary = { system: { unread: 0 }, feedback: { unread: 0 }, community: { unread: 0, hot_new: false }, total_unread: 0 };

let container: HTMLDivElement;
let root: Root;
const q = (testId: string) => container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const sw = (name: string) => q(`notification-switch-${name}`)!;
const settle = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};
const render = async (node: React.ReactNode) => {
  act(() => root.render(node));
  await settle();
};
const click = async (el: Element) => {
  act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await settle();
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(api)) fn.mockReset();
  router.replace.mockReset();
  api.getNotificationSettings.mockResolvedValue(ok(ALL_ON));
  api.putNotificationSetting.mockResolvedValue(ok(ALL_ON));
  useMessagesStore.getState().reset();
  useUIStore.setState({ toast: null });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the Notifications row in Me', () => {
  it('is not shown until the summary has answered, nor while Messages is switched off', async () => {
    await render(<NotificationsRow locale="en" />);
    expect(q('me-notifications-row')).toBeNull();
    api.getMessagesSummary.mockResolvedValue(fail(404));
    await act(async () => {
      await useMessagesStore.getState().refreshSummary();
    });
    expect(q('me-notifications-row')).toBeNull();
  });

  it('is shown while Messages is available, and opens the settings', async () => {
    api.getMessagesSummary.mockResolvedValue(ok(summary));
    await act(async () => {
      await useMessagesStore.getState().refreshSummary();
    });
    await render(<NotificationsRow locale="en" />);
    expect(q('me-notifications-row')?.getAttribute('href')).toBe('/en/notifications');
    expect(q('me-notifications-row')?.textContent).toBe('mine.notifications');
  });

  it('its screen is a sub-screen of Me', () => {
    expect(isTopLevelScreen('/en/notifications', 'en')).toBe(false);
    expect(resolveTopLevelDestination('/en/notifications', 'en')).toBe('me');
  });
});

describe('the settings', () => {
  it('four switches in order, each named by its label and described by its line, then the note; back to Me', async () => {
    await render(<NotificationSettings locale="en" />);
    const switches = Array.from(container.querySelectorAll('[role="switch"]'));
    expect(switches.map((el) => el.getAttribute('aria-label'))).toEqual(
      ['learning', 'reward', 'activity', 'security'].map((k) => `mine.notificationSettings.${k}`)
    );
    for (const el of switches) {
      expect(el.getAttribute('aria-checked')).toBe('true');
      expect(container.querySelector(`#${el.getAttribute('aria-describedby')}`)?.textContent).toMatch(/Hint$/);
    }
    expect(container.textContent).toContain('mine.notificationSettings.note');
    expect(container.querySelector('h1')?.textContent).toBe('mine.notifications');
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/en/mine');
  });

  it('a switch changes at once and sends only itself', async () => {
    let answer: (v: unknown) => void = () => {};
    api.putNotificationSetting.mockReturnValue(new Promise((r) => (answer = r)));
    await render(<NotificationSettings locale="en" />);
    await click(sw('reward'));
    expect(sw('reward').getAttribute('aria-checked')).toBe('false');
    expect(api.putNotificationSetting).toHaveBeenCalledWith('reward', false);
    // A second tap while the first save is on its way waits.
    await click(sw('reward'));
    expect(api.putNotificationSetting).toHaveBeenCalledTimes(1);
    answer(ok({ ...ALL_ON, reward: false }));
    await settle();
    expect(sw('reward').getAttribute('aria-checked')).toBe('false');
    expect(sw('learning').getAttribute('aria-checked')).toBe('true');
  });

  it('a save that fails puts the switch back, with a toast', async () => {
    api.getNotificationSettings.mockResolvedValue(ok({ ...ALL_ON, activity: false }));
    api.putNotificationSetting.mockResolvedValue(fail(500));
    await render(<NotificationSettings locale="en" />);
    await click(sw('activity'));
    expect(api.putNotificationSetting).toHaveBeenCalledWith('activity', true);
    expect(sw('activity').getAttribute('aria-checked')).toBe('false');
    expect(useUIStore.getState().toast).toEqual({ message: 'states.retry', type: 'error' });
  });

  it('Account security is shown on whatever the server returns, is unavailable, and is never sent', async () => {
    api.getNotificationSettings.mockResolvedValue(ok({ ...ALL_ON, security: false }));
    await render(<NotificationSettings locale="en" />);
    expect(sw('security').getAttribute('aria-checked')).toBe('true');
    expect(sw('security').getAttribute('aria-disabled')).toBe('true');
    await click(sw('security'));
    expect(sw('security').getAttribute('aria-checked')).toBe('true');
    expect(api.putNotificationSetting).not.toHaveBeenCalled();
  });

  it('settings that cannot be read: Try again', async () => {
    api.getNotificationSettings.mockResolvedValueOnce(fail(500));
    await render(<NotificationSettings locale="en" />);
    expect(container.querySelector('[role="switch"]')).toBeNull();
    await click(q('notification-settings-error')!);
    expect(container.querySelectorAll('[role="switch"]')).toHaveLength(4);
  });

  it('Messages switched off on the server: there is no such screen, and the app returns to Me', async () => {
    api.getNotificationSettings.mockResolvedValue(fail(404));
    await render(<NotificationSettings locale="en" />);
    expect(router.replace).toHaveBeenCalledWith('/en/mine');
    expect(useUIStore.getState().toast).toBeNull();
  });
});

describe('copy', () => {
  it('the row, four switches, four lines and the note are in every locale', async () => {
    for (const locale of ['en', 'ru', 'kk', 'uz', 'zh']) {
      const mine = ((await import(`@/lib/i18n/${locale}.json`)).default as Record<string, Record<string, unknown>>).mine;
      expect(mine.notifications, `${locale} mine.notifications`).toBeTruthy();
      const s = mine.notificationSettings as Record<string, string>;
      for (const key of ['learning', 'reward', 'activity', 'security']) {
        expect(s[key], `${locale} ${key}`).toBeTruthy();
        expect(s[`${key}Hint`], `${locale} ${key}Hint`).toBeTruthy();
      }
      expect(s.note, `${locale} note`).toBeTruthy();
    }
  });
});
