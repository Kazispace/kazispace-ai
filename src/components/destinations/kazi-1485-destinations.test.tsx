/**
 * @vitest-environment jsdom
 *
 * KAZI-1485 (Owen 2026-11-26, kazispace-ui D36): the two new destinations.
 * Messages: its own destination. ❌ Former: two sections, My messages then Forum (now three tabs, KAZI-1603).
 * Scenes: a placeholder, `studio.comingSoon`, nothing to tap.
 *
 * KAZI-1502: Scenes is Scenario English's scene list once that is switched on and open to the user
 * (`components/scenes/kazi-1502-scenes.test.tsx`). The placeholder stays for everyone else; the case here is
 * an interface that is not Chinese, where the app does not even ask the server.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const scenarioHome = vi.hoisted(() => vi.fn());

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/en/messages',
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/scenario/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/scenario/api')>()),
  getScenarioHome: scenarioHome,
}));

// Messages asks its server for nothing here: every answer is "switched off".
vi.mock('@/lib/api-client', async (orig) => ({
  ...(await orig<typeof import('@/lib/api-client')>()),
  apiRequest: vi.fn(async () => ({ success: false, status: 404 })),
}));

import { MessagesPage } from '@/components/destinations/messages-page';
import { ScenesPage } from '@/components/destinations/scenes-page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Messages', () => {
  // ❌ Former (KAZI-1485, Messages 0.1): two sections, My messages then Forum. Since kazispace-ui D62 the
  // destination has three tabs; what they show is in `components/messages/kazi-1603-messages.test.tsx`.
  it('is the destination, with a row of three tabs', () => {
    act(() => root.render(<MessagesPage locale="en" />));
    expect(container.querySelector('h1')?.textContent).toBe('nav.messages');
    expect(Array.from(container.querySelectorAll('[role="tab"]')).map((el) => el.textContent)).toEqual([
      'messages.tab.system',
      'messages.tab.feedback',
      'messages.tab.community',
    ]);
  });
});

describe('Scenes', () => {
  it('is a placeholder with nothing to tap', () => {
    act(() =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <ScenesPage locale="en" />
        </QueryClientProvider>
      )
    );
    expect(scenarioHome).not.toHaveBeenCalled();
    expect(container.querySelector('h1')?.textContent).toBe('nav.scenes');
    expect(container.querySelector('[data-testid="scenes-coming-soon"]')?.textContent).toBe('studio.comingSoon');
    expect(container.querySelector('a, button')).toBeNull();
  });
});

describe('copy', () => {
  it('has the Messages and Exam keys in every locale', async () => {
    for (const locale of ['en', 'ru', 'kk', 'uz', 'zh']) {
      const messages = (await import(`@/lib/i18n/${locale}.json`)).default as Record<
        string,
        Record<string, unknown>
      >;
      // ❌ Former (0.1): also `personal`, `forum`, `personalEmpty`, `forumEmpty`, removed in Messages 0.2.
      for (const key of ['unread', 'tabs', 'markAllRead']) {
        expect(messages.messages[key], `${locale} messages.${key}`).toBeTruthy();
      }
      expect((messages.exam.mode as Record<string, string>).chat).toBeTruthy();
      expect((messages.exam.mode as Record<string, string>).form).toBeTruthy();
    }
  });
});
