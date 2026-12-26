/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { useAuthStore, useUIStore } from '@/lib/store';
import type { User } from '@/types';

const useBillingMock = vi.hoisted(() => vi.fn());
const usePlansMock = vi.hoisted(() => vi.fn((): { data: unknown } => ({ data: null })));
const useNbaActionMock = vi.hoisted(() => vi.fn());
const getMeMock = vi.hoisted(() => vi.fn());
const pushMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => '/en/mine',
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/hooks/use-billing', () => ({
  useBilling: () => useBillingMock(),
}));

vi.mock('@/hooks/use-plans', () => ({
  usePlans: () => usePlansMock(),
}));

vi.mock('@/hooks/use-nba-action', () => ({
  useNbaAction: () => useNbaActionMock(),
}));

// KAZI-1209 part 5: the radio row reads the radio's status itself; its own tests cover it
// (`kazi-1209-radio-replay.test.tsx`), so it is a stub here.
vi.mock('@/components/radio/clear-radio-data-row', () => ({ ClearRadioDataRow: () => null }));
vi.mock('@/components/listening/clear-fun-listening-row', () => ({ ClearFunListeningRow: () => null }));
// KAZI-1792: the My memory row reads its own switch; pinned in kazi-1792-my-memory.test.tsx.
vi.mock('@/components/memory/my-memory-row', () => ({ MyMemoryRow: () => null }));
vi.mock('@/lib/api-client', () => ({
  getMe: () => getMeMock(),
}));

import MinePage from '@/app/[locale]/(workspace)/mine/page';

function sampleUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    displayName: 'Ada Lovelace',
    createdAt: '2026-08-17T00:00:00Z',
    updatedAt: '2026-08-17T00:00:00Z',
    ...overrides,
  };
}

describe('KAZI-659 /mine page', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  let confirmSpy: MockInstance<Window['confirm']>;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    useBillingMock.mockReset();
    useNbaActionMock.mockReset();
    getMeMock.mockReset();
    pushMock.mockReset();
    useBillingMock.mockReturnValue({
      balance: { cvCredits: 2, interviewCredits: 1 },
      plan: null,
      isLoading: false,
    });
    useNbaActionMock.mockReturnValue({ nba: null, isLoading: false });
    getMeMock.mockResolvedValue({ success: false });
    useUIStore.setState({ isTelegramMiniApp: false });
    useAuthStore.setState({
      token: 'tok',
      user: sampleUser(),
      isLoggedIn: true,
      authReady: true,
    });
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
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
    confirmSpy.mockRestore();
    useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: false });
  });

  // ❌ Former (PR #215): a credits row with CV credits, mock interviews and a streak tile (always "0").
  // ✅ KAZI-1560: KaziSpace is an English-learning partner; the row is gone (the streak was fake data).
  it('renders the logged-in user’s name and no credits row', async () => {
    await act(async () => {
      root!.render(<MinePage params={{ locale: 'en' }} />);
    });

    expect(host?.textContent).toContain('Ada Lovelace');
    expect(host?.querySelector('.grid-cols-3')).toBeNull();
    expect(host?.textContent).not.toContain('cvCreditsLabel');
    expect(host?.textContent).not.toContain('mockInterviewsLabel');
    expect(host?.textContent).not.toContain('streakLabel');
  });

  it('groups Me as D23 sets out: profile, settings, payments, linked accounts, then sign out', async () => {
    useAuthStore.setState({
      user: sampleUser({ targetRole: 'Data analyst', englishLevel: 'intermediate' }),
    });
    await act(async () => {
      root!.render(<MinePage params={{ locale: 'en' }} />);
    });

    const groups = Array.from(host?.querySelectorAll('section > h3') ?? []).map(
      (h) => h.textContent
    );
    expect(groups).toEqual([
      'profilePreferencesGroupTitle',
      'systemSettingsGroupTitle',
      'billingServicesGroupTitle',
      'linkedAccountsGroupTitle',
    ]);
    // Profile rows show their current value. KAZI-1560: English level only; no target role row.
    expect(host?.textContent).not.toContain('Data analyst');
    expect(host?.textContent).not.toContain('targetRoleLabel');
    expect(host?.textContent).toContain('englishLevels.intermediate');
    // Payments: balance and history, then subscription.
    const hrefs = Array.from(host?.querySelectorAll('a') ?? []).map((a) => a.getAttribute('href'));
    // (The Upgrade button above also links to /subscription; compare with the row.)
    expect(hrefs.indexOf('/en/ledger')).toBeLessThan(hrefs.lastIndexOf('/en/subscription'));
    // Resumes and interview records live in Studio now, not on Me.
    expect(host?.textContent).not.toContain('cvRepoLabel');
    expect(host?.textContent).not.toContain('interviewRecordsLabel');
    expect(hrefs).not.toContain('/en/interview');
  });

  // KAZI-1485 (D36): Studio is no longer a destination; it is Me's first row, above the account list.
  it.each([
    ['a plan is on sale to the user', { plans: [{ kind: 'subscription' }, { kind: 'pack' }] }, 'upgradeButton'],
    ['only credit packs are', { plans: [{ kind: 'pack' }] }, 'buy'],
    ['the list is not in, or failed', null, 'buy'],
  ])('names the buy button after what the plan list holds: %s', async (_name, data, label) => {
    usePlansMock.mockReturnValue({ data });
    await act(async () => root!.render(<MinePage params={{ locale: 'en' }} />));
    expect(host!.querySelector('a[href="/en/subscription"] button')?.textContent).toBe(label);
  });

  it('opens Studio from its first row, before the account groups', async () => {
    useAuthStore.setState({ user: sampleUser() });
    await act(async () => {
      root!.render(<MinePage params={{ locale: 'en' }} />);
    });
    const row = host?.querySelector('[data-testid="me-studio-row"]');
    expect(row?.getAttribute('href')).toBe('/en/clinic/hub');
    const firstGroup = host?.querySelector('section > h3');
    expect(firstGroup && row!.compareDocumentPosition(firstGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('falls back to a guest label when there is no user', async () => {
    useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: true });

    await act(async () => {
      root!.render(<MinePage params={{ locale: 'en' }} />);
    });

    expect(host?.textContent).toContain('Guest User');
  });

  it('logs out and navigates to /login when the user confirms', async () => {
    await act(async () => {
      root!.render(<MinePage params={{ locale: 'en' }} />);
    });

    const logoutButton = Array.from(host?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('logoutLabel')
    );
    expect(logoutButton).toBeDefined();

    await act(async () => {
      logoutButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(confirmSpy).toHaveBeenCalled();
    expect(useAuthStore.getState().isLoggedIn).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(pushMock).toHaveBeenCalledWith('/en/login');
  });

  it('does not log out when the user cancels the confirm dialog', async () => {
    confirmSpy.mockReturnValue(false);

    await act(async () => {
      root!.render(<MinePage params={{ locale: 'en' }} />);
    });

    const logoutButton = Array.from(host?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('logoutLabel')
    );

    await act(async () => {
      logoutButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(useAuthStore.getState().isLoggedIn).toBe(true);
    expect(pushMock).not.toHaveBeenCalled();
  });
});
