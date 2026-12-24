/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUIStore } from '@/lib/store';

// ❌ Former: the page read `useBilling`. ✅ KAZI-1768: it reads the billing summary (`getAccountSummary`) for the parts.
const getAccountSummary = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/en/credits',
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/lib/api-client', () => ({
  getAccountSummary: (...a: unknown[]) => getAccountSummary(...a),
}));

const summary = (balance: number) => ({
  success: true,
  data: { credits: { balance }, subscription: null, next_period_order: null },
});

import CreditsPage from '@/app/[locale]/(workspace)/credits/page';

describe('KAZI-659 /credits page', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    getAccountSummary.mockReset();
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

  it('renders the credit balances once loaded', async () => {
    getAccountSummary.mockResolvedValue(summary(3));

    await act(async () => {
      root!.render(<CreditsPage params={{ locale: 'en' }} />);
    });

    expect(host?.textContent).toContain('title');
    // KAZI-1564: the whole balance in one number; the old interview-credit bucket is not shown on its own.
    const values = Array.from(host?.querySelectorAll('.text-4xl') ?? []).map(
      (el) => el.textContent
    );
    expect(values).toEqual(['3']);
    expect(host?.textContent).not.toContain('currentBalance');
    expect(host?.textContent).not.toContain('loadFailed');
  });

  it('shows a loading state before mount/while billing is loading', async () => {
    getAccountSummary.mockReturnValue(new Promise(() => {}));

    await act(async () => {
      root!.render(<CreditsPage params={{ locale: 'en' }} />);
    });

    // ❌ Former: a `loading` line. ✅ KAZI-1768: skeleton rows (kazispace-ui credits.md, Credits page states).
    expect(host?.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('shows an error state when billing fails to load, without crashing', async () => {
    getAccountSummary.mockResolvedValue({ success: false, error: 'network error' });

    await act(async () => {
      root!.render(<CreditsPage params={{ locale: 'en' }} />);
    });

    expect(host?.textContent).toContain('loadFailed');
  });

  it('links "buy credits" to the subscription page', async () => {
    getAccountSummary.mockResolvedValue(summary(0));

    await act(async () => {
      root!.render(<CreditsPage params={{ locale: 'ru' }} />);
    });

    // ❌ Former: the link was `/ru/subscription`.
    // ✅ KAZI-1650: from a not-enough-credits entry the plan page puts the credit packs first (`?first=pack`).
    const link = host?.querySelector('a[href="/ru/subscription?first=pack"]');
    expect(link).not.toBeNull();
  });
});
