/**
 * @vitest-environment jsdom
 *
 * KAZI-1750 (kazispace-ui Me 0.5, client contract 2.15.0): Me shows the user number under the name, once: a name that
 * is the number, or no name, gives one line "ID {userNo}" in the name's place; ⛔ the internal `user_id` is never shown.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore, useUIStore } from '@/lib/store';
import type { User } from '@/types';

const useBillingMock = vi.hoisted(() => vi.fn());
const useNbaActionMock = vi.hoisted(() => vi.fn());
const getMeMock = vi.hoisted(() => vi.fn());
const pushMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => '/en/mine',
}));

vi.mock('next-intl', () => ({
  // Interpolates like next-intl, so the user number shows in the rendered text.
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    key === 'userNo' && values ? `ID ${values.userNo}` : key,
}));

vi.mock('@/hooks/use-billing', () => ({
  useBilling: () => useBillingMock(),
}));

vi.mock('@/hooks/use-plans', () => ({ usePlans: () => ({ data: null }) }));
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

import { mapUserFromApi, userNoFromApi } from '@/lib/api-mappers';

function sampleUser(overrides: Partial<User> = {}): User {
  return {
    id: '82341',
    userNo: 'c483920175',
    displayName: 'Ada Lovelace',
    createdAt: '2026-08-17T00:00:00Z',
    updatedAt: '2026-08-17T00:00:00Z',
    ...overrides,
  };
}

describe('KAZI-1750 user number: mapping /me', () => {
  it('reads user_no and keeps the internal id apart', () => {
    const user = mapUserFromApi({ user_id: '82341', user_no: 'g017364829', display_name: 'Aigerim' });
    expect(user.userNo).toBe('g017364829');
    expect(user.id).toBe('82341');
    expect(user.displayName).toBe('Aigerim');
  });

  it('with no name, the user number takes its place — never "User {id}"', () => {
    const user = mapUserFromApi({ user_id: '82341', user_no: 'c483920175' });
    expect(user.displayName).toBe('c483920175');
    expect(user.displayName).not.toContain('82341');
  });

  it('with neither, the name is empty (the screen shows its own fallback), still not the id', () => {
    const user = mapUserFromApi({ user_id: '82341' });
    expect(user.userNo).toBeNull();
    expect(user.displayName).toBe('');
  });

  it.each([[null], [undefined], [''], ['82341'], ['x123456789'], ['c12345678'], ['c1234567890'], [123456789]])(
    'a value not in the contract shape (%s) reads as no number',
    (value) => {
      expect(userNoFromApi(value)).toBeNull();
    }
  );
});

describe('KAZI-1750 user number: the Me header', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    useBillingMock.mockReset();
    useNbaActionMock.mockReset();
    getMeMock.mockReset();
    useBillingMock.mockReturnValue({ balance: { cvCredits: 0, interviewCredits: 0 }, plan: null, isLoading: false });
    useNbaActionMock.mockReturnValue({ nba: null, isLoading: false });
    getMeMock.mockResolvedValue({ success: false });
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
    useAuthStore.setState({ token: null, user: null, isLoggedIn: false, authReady: false });
  });

  async function render(user: User | null) {
    useAuthStore.setState({ token: user ? 'tok' : null, user, isLoggedIn: !!user, authReady: true });
    await act(async () => {
      root!.render(<MinePage params={{ locale: 'en' }} />);
    });
  }

  it('shows the user number under the name, and not the internal id', async () => {
    await render(sampleUser());
    const line = host?.querySelector('[data-testid="me-user-no"]');
    expect(line?.textContent).toBe('ID c483920175');
    expect(host?.textContent).toContain('Ada Lovelace');
    expect(host?.textContent).not.toContain('82341');
  });

  it('shows the number once when the name is the number (a new account)', async () => {
    await render(sampleUser({ displayName: 'c483920175' }));
    const lines = host?.querySelectorAll('[data-testid="me-user-no"]') ?? [];
    expect(lines.length).toBe(1);
    expect(lines[0].tagName).toBe('H2');
    expect(lines[0].textContent).toBe('ID c483920175');
    expect(host?.textContent?.split('c483920175').length).toBe(2);
  });

  it('shows the number once when the account has no name', async () => {
    await render(sampleUser({ displayName: '' }));
    expect(host?.querySelector('h2')?.textContent).toBe('ID c483920175');
    expect(host?.textContent).not.toContain('Guest User');
    expect(host?.textContent?.split('c483920175').length).toBe(2);
  });

  it('leaves the line out when the account has no number', async () => {
    await render(sampleUser({ userNo: null }));
    expect(host?.querySelector('[data-testid="me-user-no"]')).toBeNull();
    expect(host?.textContent).not.toContain('82341');
  });

  it('a signed-out Me has no number line', async () => {
    await render(null);
    expect(host?.querySelector('[data-testid="me-user-no"]')).toBeNull();
  });
});
