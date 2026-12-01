/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUIStore } from '@/lib/store';

const useBillingMock = vi.hoisted(() => vi.fn());
const searchRef = vi.hoisted(() => ({ value: '' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/en/subscription',
  useSearchParams: () => new URLSearchParams(searchRef.value),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/hooks/use-billing', () => ({
  useBilling: () => useBillingMock(),
}));

import SubscriptionPage from '@/app/[locale]/(workspace)/subscription/page';

describe('KAZI-659 /subscription page', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    searchRef.value = '';
    useBillingMock.mockReset();
    useBillingMock.mockReturnValue({ plan: null, isLoading: false });
    useUIStore.setState({ isTelegramMiniApp: false });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
  });

  it('renders the PRO plan with its four features and price', async () => {
    await act(async () => {
      root!.render(<SubscriptionPage params={{ locale: 'en' }} />);
    });

    expect(host?.textContent).toContain('proMonthlyName');
    expect(host?.textContent).toContain('proTabDesc');
    for (const key of ['proFeature1', 'proFeature2', 'proFeature3', 'proFeature4']) {
      expect(host?.textContent).toContain(key);
    }
    expect(host?.textContent).not.toContain('sprint7dName');
  });

  // ❌ Former: a Sprint tab switched to the 7/14/28-day Career Sprint plans.
  // ✅ KAZI-1560: Career Sprint is gone; Pro is the only plan, shown without a tab list.
  it('has no Career Sprint tab and no tab list', async () => {
    await act(async () => {
      root!.render(<SubscriptionPage params={{ locale: 'en' }} />);
    });

    const buttons = Array.from(host?.querySelectorAll('button') ?? []);
    expect(buttons.find((b) => b.textContent === 'sprintTab')).toBeUndefined();
    expect(buttons.find((b) => b.textContent === 'proTab')).toBeUndefined();
    expect(host?.textContent).not.toContain('sprintTab');
    expect(host?.textContent).not.toContain('sprint14dName');
  });

  // Review follow-up (PR #215): the original version of this test counted
  // `.rounded-full` elements (a base class every `Badge` carries, including
  // the always-rendered "savePercentage" badge inside the PRO card) instead
  // of asserting the badge's own copy, and its `loaded` fixture used a
  // `tier` field the page never reads -- `planBadgeKey()` reads `plan_type`
  // (see api-mappers.ts), so that fixture was silently exercising the same
  // `freeTrialBadge` fallback as `plan: null`, not a real "loaded" plan.
  it('renders no plan badge copy while billing is loading, then the free-tier badge once loaded', async () => {
    useBillingMock.mockReturnValue({ plan: null, isLoading: true });
    await act(async () => {
      root!.render(<SubscriptionPage params={{ locale: 'en' }} />);
    });
    expect(host?.textContent).not.toContain('freeTrialBadge');
    expect(host?.textContent).not.toContain('proBadge');
    expect(host?.textContent).not.toContain('sprintBadge');

    act(() => {
      root!.unmount();
    });
    root = createRoot(host!);
    useBillingMock.mockReturnValue({ plan: { plan_type: 'free' }, isLoading: false });
    await act(async () => {
      root!.render(<SubscriptionPage params={{ locale: 'en' }} />);
    });

    expect(host?.textContent).toContain('freeTrialBadge');
  });

  it('renders the pro-tier badge for a pro plan_type', async () => {
    useBillingMock.mockReturnValue({ plan: { plan_type: 'pro_monthly' }, isLoading: false });
    await act(async () => {
      root!.render(<SubscriptionPage params={{ locale: 'en' }} />);
    });

    expect(host?.textContent).toContain('proBadge');
    expect(host?.textContent).not.toContain('freeTrialBadge');
  });

  // Page header spec 0.2, "Back target": back returns to the screen that opened this
  // one, and the label names it. Upgrade prompts in Chat add `?return=chat`.
  it.each([
    ['', '/en/mine', 'me'],
    ['?return=chat', '/en/chat', 'chat'],
    // D37: the Radio destination's plan line.
    ['?return=radio', '/en/radio', 'radio'],
    ['?return=other', '/en/mine', 'me'],
  ])('back link for %j goes to %s labelled %s', async (search, href, label) => {
    searchRef.value = search;
    await act(async () => {
      root!.render(<SubscriptionPage params={{ locale: 'en' }} />);
    });
    const back = host?.querySelector('a[aria-label="backTo"]');
    expect(back?.getAttribute('href')).toBe(href);
    expect(back?.textContent).toBe(label);
  });
});
