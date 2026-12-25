/**
 * @vitest-environment jsdom
 *
 * KAZI-1779 — the starting-point card (kazispace-ui Exam 0.26 "Starting point").
 */
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getEnglishAbility = vi.hoisted(() => vi.fn());
const patchMe = vi.hoisted(() => vi.fn());
vi.mock('@/lib/english-api', () => ({ getEnglishAbility }));
vi.mock('@/lib/api-client', () => ({ patchMe, getMe: vi.fn() }));

import { StartLevelCard, startLevelDoneKey } from '@/components/exam/start-level-card';
import { useAuthStore } from '@/lib/store';
import messages from '@/lib/i18n/en.json';
import type { User } from '@/types';

const user = { id: 'u1', displayName: 'A', preferencesUpdatedAt: 'T1', createdAt: '', updatedAt: '' } as User;
let container: HTMLDivElement;
let root: Root;

const asks = (start_level: unknown) => getEnglishAbility.mockResolvedValue({ success: true, data: { start_level } });

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 10)));

async function render(shown = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const draw = async (s: boolean) => {
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
            <StartLevelCard shown={s} />
          </NextIntlClientProvider>
        </QueryClientProvider>
      )
    );
    await settle();
  };
  await draw(shown);
  return draw;
}
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;
const tap = async (id: string) => {
  act(() => q(id)!.click());
  await settle();
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  getEnglishAbility.mockReset();
  patchMe.mockReset();
  useAuthStore.setState({ isLoggedIn: true, user });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useAuthStore.setState({ isLoggedIn: false, user: null });
});

describe('when it is asked', () => {
  it('ask ⇒ three options and Skip, with no level named', async () => {
    asks({ value: null, ask: true });
    await render();
    const text = q('start-level-card')!.textContent!;
    expect(container.querySelectorAll('button')).toHaveLength(4);
    expect(text).toContain('Just starting');
    expect(text).not.toMatch(/\b[ABC][12]\b/);
  });

  it.each([['an older server', undefined], ['the switch off', null], ['answered or practised', { value: 'basic', ask: false }]])(
    '%s ⇒ nothing',
    async (_, start) => {
      asks(start);
      await render();
      expect(q('start-level-card')).toBeNull();
    }
  );

  it('once the server says no, later visits do not read the ability again; null is not remembered', async () => {
    asks(null);
    await render();
    expect(window.localStorage.getItem(startLevelDoneKey('u1'))).toBeNull();
    asks({ value: null, ask: false });
    act(() => root.unmount());
    root = createRoot(container);
    await render();
    expect(window.localStorage.getItem(startLevelDoneKey('u1'))).toBe('1');
    getEnglishAbility.mockClear();
    act(() => root.unmount());
    root = createRoot(container);
    await render();
    expect(getEnglishAbility).not.toHaveBeenCalled();
  });

  it('signed out ⇒ nothing, and nothing is read', async () => {
    useAuthStore.setState({ isLoggedIn: false, user: null });
    await render();
    expect(q('start-level-card')).toBeNull();
    expect(getEnglishAbility).not.toHaveBeenCalled();
  });
});

describe('saving', () => {
  beforeEach(() => asks({ value: null, ask: true }));

  it('a tap saves the value with the lock stamp, then closes the card', async () => {
    patchMe.mockResolvedValue({ success: true, data: { ...user, preferencesUpdatedAt: 'T2' } });
    await render();
    await tap('start-level-beginner');
    expect(patchMe).toHaveBeenCalledWith({
      preferences: { english: { start_level: 'beginner' } },
      preferences_updated_at: 'T1',
    });
    expect(q('start-level-card')).toBeNull();
    expect(useAuthStore.getState().user?.preferencesUpdatedAt).toBe('T2');
    expect(window.localStorage.getItem(startLevelDoneKey('u1'))).toBe('1');
  });

  it('a stale stamp is retried once with the current one', async () => {
    patchMe
      .mockResolvedValueOnce({ success: false, errorCode: 'PREFERENCES_CONFLICT', errorDetail: { preferences_updated_at: 'T9' } })
      .mockResolvedValueOnce({ success: true, data: user });
    await render();
    await tap('start-level-basic');
    expect(patchMe.mock.calls[1][0].preferences_updated_at).toBe('T9');
    expect(q('start-level-card')).toBeNull();
  });

  it('a failed save keeps the card and says so', async () => {
    patchMe.mockResolvedValue({ success: false, error: 'x' });
    await render();
    await tap('start-level-fluent');
    expect(q('start-level-failed')?.textContent).toBe("That didn't save. Please try again.");
    expect(window.localStorage.getItem(startLevelDoneKey('u1'))).toBeNull();
  });

  it('an answer after practice is refused by the server: the card closes for good', async () => {
    patchMe.mockResolvedValue({ success: false, errorCode: 'START_LEVEL_LOCKED' });
    await render();
    await tap('start-level-basic');
    expect(patchMe).toHaveBeenCalledTimes(1);
    expect(q('start-level-card')).toBeNull();
    expect(window.localStorage.getItem(startLevelDoneKey('u1'))).toBe('1');
  });

  it('a set graded while the card is open withdraws it', async () => {
    const tick = vi.spyOn(window, 'setInterval');
    await render();
    const recheck = tick.mock.calls.find((c) => c[1] === 60_000)![0] as () => void;
    tick.mockRestore();
    asks({ value: null, ask: false });
    act(() => recheck());
    await settle();
    expect(q('start-level-card')).toBeNull();
  });

  it('Skip closes it even when the save fails, and it stays closed after Passport mode', async () => {
    patchMe.mockResolvedValue({ success: false, error: 'x' });
    const draw = await render();
    await tap('start-level-skip');
    expect(q('start-level-card')).toBeNull();
    await draw(false);
    await draw(true);
    expect(q('start-level-card')).toBeNull();
  });
});
