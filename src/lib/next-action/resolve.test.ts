import { describe, expect, it } from 'vitest';

import {
  type InSpaceChatPromptType,
  resolveInSpaceChatPrompt,
} from '@/lib/next-action/i18n-prompts';
import en from '@/lib/i18n/en.json';
import kk from '@/lib/i18n/kk.json';
import ru from '@/lib/i18n/ru.json';
import uz from '@/lib/i18n/uz.json';
import zh from '@/lib/i18n/zh.json';
import { SUPPORTED_LOCALES } from '@/lib/constants';
import {
  resolveNextActionChatPrompt,
  resolveNextActionHref,
} from '@/lib/next-action/resolve';

describe('next-action resolve (KAZI-321)', () => {
  // ❌ Former: `open_interview` opened /interview, `open_list` the job list, a `/cv` path the CV rail.
  // ✅ KAZI-1564: those pages are gone; such actions are never rendered (english-only.ts), and an
  // old explicit path is only locale-prefixed (the middleware sends /cv, /jobs, /interview to Exam).
  it('no longer deep-links job / CV / interview actions by type', () => {
    for (const type of ['mock_interview', 'open_interview', 'open_list', 'view_job_recommendations', 'cv_builder']) {
      expect(resolveNextActionHref('en', { type }), type).toBeNull();
    }
  });

  it('locale-prefixes explicit paths', () => {
    expect(
      resolveNextActionHref('ru', {
        type: 'mock_interview',
        path: '/interview',
      })
    ).toBe('/ru/interview');
    expect(
      resolveNextActionHref('en', {
        type: 'cv_builder',
        path: '/en/cv?job_id=job-1',
      })
    ).toBe('/en/cv?job_id=job-1');
  });

  // Page header spec 0.2, "Back target": reply buttons open plan / profile with a
  // Chat origin so their back link returns to Chat, not Me.
  it('marks plan and profile opened from a reply as opened from Chat', () => {
    expect(resolveNextActionHref('en', { type: 'upgrade_pro' })).toBe('/en/subscription?return=chat');
    expect(resolveNextActionHref('en', { type: 'unlock_pro' })).toBe('/en/subscription?return=chat');
    expect(resolveNextActionHref('ru', { type: 'complete_profile' })).toBe('/ru/profile?return=chat');
    expect(resolveNextActionHref('en', { type: 'open_list', path: '/subscription' })).toBe(
      '/en/subscription?return=chat'
    );
    expect(resolveNextActionHref('en', { type: 'open_list', path: '/en/profile' })).toBe(
      '/en/profile?return=chat'
    );
    // An explicit query from the backend is kept as sent.
    expect(resolveNextActionHref('en', { type: 'open_list', path: '/profile?return=chat' })).toBe(
      '/en/profile?return=chat'
    );
  });

  it('resolves locale-specific in-chat prompts', () => {
    expect(resolveNextActionChatPrompt({ type: 'english_tutor' }, 'en')).toMatch(/english/i);
    expect(resolveNextActionChatPrompt({ type: 'english_tutor' }, 'zh')).toBeTruthy();
    expect(
      resolveNextActionChatPrompt({
        type: 'task_select',
        payload: '  Speaking practice  ',
      }, 'en')
    ).toBe('Speaking practice');
  });

  it('sends no prompt for a retired job / CV / interview action type', () => {
    for (const type of ['mock_interview', 'cv_builder', 'edit_cv', 'job_search']) {
      expect(resolveNextActionChatPrompt({ type }, 'en'), type).toBeNull();
    }
  });

  it('returns null prompt for navigation-only actions', () => {
    expect(
      resolveNextActionChatPrompt({ type: 'open_interview' }, 'en')
    ).toBeNull();
  });

  it('falls back to English prompts for unknown locale keys', () => {
    const enPrompt = resolveInSpaceChatPrompt('en', 'english_tutor');
    expect(enPrompt).toBeTruthy();
    expect(resolveInSpaceChatPrompt('xx' as 'en', 'english_tutor')).toBe(enPrompt);
  });

  it('uses only known inSpacePrompts keys in every locale bundle', () => {
    const bundles = { en, ru, kk, uz, zh };
    const allowed = new Set<InSpaceChatPromptType>(['english_tutor']);
    for (const locale of SUPPORTED_LOCALES) {
      const prompts = bundles[locale].chat.inSpacePrompts;
      if (!prompts) continue;
      for (const key of Object.keys(prompts)) {
        expect(
          allowed.has(key as InSpaceChatPromptType),
          `${locale}: unknown inSpacePrompts key "${key}"`
        ).toBe(true);
      }
    }
  });
});
