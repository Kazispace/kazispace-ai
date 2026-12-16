/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

const patchMe = vi.fn();
const getMe = vi.fn();
vi.mock('@/lib/api-client', () => ({
  patchMe: (...args: unknown[]) => patchMe(...args),
  getMe: (...args: unknown[]) => getMe(...args),
}));

import { SearchPrefsToggles } from '@/components/chat/search-prefs-toggles';
import { searchPrefsFromApi } from '@/lib/api-mappers';
import { saveSearchPrefs } from '@/lib/search-prefs';
import { useAuthStore, useUIStore } from '@/lib/store';
import type { User } from '@/types';

const USER: User = {
  id: '7',
  displayName: 'U',
  createdAt: '',
  updatedAt: '',
  preferencesUpdatedAt: '2026-12-16T00:00:00',
};

const flush = () => act(async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
});

/**
 * KAZI-1691 (design kazi-search-cap-defaults-v1.0.md §4): the composer's Deep Search switch
 * (on by default) and EN / 中 answer-language toggle, saved per user via PATCH /me.
 */
describe('KAZI-1691 search prefs', () => {
  describe('searchPrefsFromApi', () => {
    it('defaults to deep on and no forced language', () => {
      expect(searchPrefsFromApi(undefined)).toEqual({ deep: true, answerLanguage: null });
      expect(searchPrefsFromApi({ search: { deep: 'no', answer_language: 'fr' } })).toEqual({
        deep: true,
        answerLanguage: null,
      });
    });
    it('reads saved values', () => {
      expect(searchPrefsFromApi({ search: { deep: false, answer_language: 'zh' } })).toEqual({
        deep: false,
        answerLanguage: 'zh',
      });
    });
  });

  describe('saveSearchPrefs', () => {
    beforeEach(() => {
      patchMe.mockReset();
      getMe.mockReset();
    });

    it('sends the patch with the stamp', async () => {
      patchMe.mockResolvedValue({ success: true, data: USER });
      await saveSearchPrefs({ deep: false }, 'T1');
      expect(patchMe).toHaveBeenCalledWith({
        preferences: { search: { deep: false } },
        preferences_updated_at: 'T1',
      });
    });

    it('re-reads the stamp once on a conflict', async () => {
      patchMe
        .mockResolvedValueOnce({ success: false, errorCode: 'PREFERENCES_CONFLICT', status: 409 })
        .mockResolvedValueOnce({ success: true, data: USER });
      getMe.mockResolvedValue({ success: true, data: { ...USER, preferencesUpdatedAt: 'T2' } });
      const res = await saveSearchPrefs({ answer_language: 'zh' }, 'T1');
      expect(res.success).toBe(true);
      expect(patchMe).toHaveBeenCalledTimes(2);
      expect(patchMe.mock.calls[1][0].preferences_updated_at).toBe('T2');
    });

    it('retries with the stamp from the 409 body, without a second GET /me', async () => {
      patchMe
        .mockResolvedValueOnce({
          success: false,
          errorCode: 'PREFERENCES_CONFLICT',
          status: 409,
          errorDetail: { error_code: 'PREFERENCES_CONFLICT', preferences_updated_at: 'T3' },
        })
        .mockResolvedValueOnce({ success: true, data: USER });
      const res = await saveSearchPrefs({ deep: false }, null);
      expect(res.success).toBe(true);
      expect(patchMe.mock.calls[1][0].preferences_updated_at).toBe('T3');
      expect(getMe).not.toHaveBeenCalled();
    });

    it('does not retry other errors', async () => {
      patchMe.mockResolvedValue({ success: false, errorCode: 'VALIDATION_ERROR', status: 422 });
      const res = await saveSearchPrefs({ deep: true }, 'T1');
      expect(res.success).toBe(false);
      expect(patchMe).toHaveBeenCalledTimes(1);
      expect(getMe).not.toHaveBeenCalled();
    });
  });

  describe('Deep-off hint', () => {
    // kazispace-ai #379 review: the hint may quote only a phrase the backend treats as an explicit deep ask
    // (copied by hand from backend `backend/router.py` `_EXPLICIT_RESEARCH_MARKERS` — re-check it there if a marker changes;
    // that list has no Russian marker).
    const BACKEND_MARKERS = ['深入研究', '深度研究', '深度调研', 'deep research', 'in-depth research'];
    it.each(['en', 'zh', 'ru'])('%s quotes a backend marker', async (lang) => {
      const dict = (await import(`@/lib/i18n/${lang}.json`)).default as Record<string, Record<string, string>>;
      const hint = Object.values(dict)
        .map((ns) => (ns && typeof ns === 'object' ? ns.deepSearchOffHint : undefined))
        .find(Boolean) as string;
      expect(hint).toBeTruthy();
      expect(BACKEND_MARKERS.some((m) => hint.toLowerCase().includes(m))).toBe(true);
    });
  });

  describe('SearchPrefsToggles', () => {
    let root: Root;
    let host: HTMLDivElement;

    beforeAll(() => {
      (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    });

    beforeEach(() => {
      patchMe.mockReset();
      getMe.mockReset();
      useUIStore.setState({ toast: null });
      useAuthStore.setState({ isLoggedIn: true, user: { ...USER } });
      host = document.createElement('div');
      document.body.appendChild(host);
      root = createRoot(host);
    });

    afterEach(() => {
      act(() => root.unmount());
      host.remove();
    });

    const mount = () => act(() => root.render(<SearchPrefsToggles />));
    const deep = () => host.querySelector('[data-testid="search-deep-toggle"]') as HTMLButtonElement;
    const lang = (c: 'en' | 'zh') =>
      host.querySelector(`[data-testid="search-lang-${c}"]`) as HTMLButtonElement;

    it('is hidden when logged out', () => {
      useAuthStore.setState({ isLoggedIn: false, user: null });
      mount();
      expect(host.querySelector('[data-testid="search-prefs-toggles"]')).toBeNull();
    });

    it('defaults to Deep on and EN', () => {
      mount();
      expect(deep().getAttribute('aria-checked')).toBe('true');
      expect(lang('en').getAttribute('aria-checked')).toBe('true');
      expect(lang('zh').getAttribute('aria-checked')).toBe('false');
    });

    it('turning Deep off saves deep=false', async () => {
      patchMe.mockResolvedValue({
        success: true,
        data: { ...USER, searchPrefs: { deep: false, answerLanguage: null }, preferencesUpdatedAt: 'T9' },
      });
      mount();
      act(() => deep().click());
      await flush();
      expect(patchMe.mock.calls[0][0].preferences).toEqual({ search: { deep: false } });
      expect(deep().getAttribute('aria-checked')).toBe('false');
      expect(useAuthStore.getState().user?.preferencesUpdatedAt).toBe('T9');
      // #379 review B: touch browsers never show `title`, so the hint is said once after the switch.
      expect(useUIStore.getState().toast).toEqual({ message: 'deepSearchOffHint', type: 'info' });
    });

    it('turning Deep on says the on-hint', async () => {
      useAuthStore.setState({ isLoggedIn: true, user: { ...USER, searchPrefs: { deep: false, answerLanguage: null } } });
      patchMe.mockResolvedValue({
        success: true,
        data: { ...USER, searchPrefs: { deep: true, answerLanguage: null } },
      });
      mount();
      act(() => deep().click());
      await flush();
      expect(useUIStore.getState().toast).toEqual({ message: 'deepSearchOnHint', type: 'info' });
    });

    it('the Deep pill keeps its accessible name when the label is hidden on narrow screens', () => {
      mount();
      expect(deep().getAttribute('aria-label')).toBe('deepSearch');
      expect(deep().querySelector('span')?.className).toContain('hidden sm:inline');
    });

    it('中 forces Chinese answers', async () => {
      patchMe.mockResolvedValue({
        success: true,
        data: { ...USER, searchPrefs: { deep: true, answerLanguage: 'zh' } },
      });
      mount();
      act(() => lang('zh').click());
      await flush();
      expect(patchMe.mock.calls[0][0].preferences).toEqual({ search: { answer_language: 'zh' } });
      expect(lang('zh').getAttribute('aria-checked')).toBe('true');
    });

    it('a failed save puts the control back and says so', async () => {
      patchMe.mockResolvedValue({ success: false, errorCode: 'VALIDATION_ERROR', status: 422 });
      mount();
      act(() => deep().click());
      await flush();
      expect(deep().getAttribute('aria-checked')).toBe('true');
      expect(useUIStore.getState().toast?.message).toBe('searchPrefsSaveFailed');
    });
  });
});
