/**
 * @vitest-environment jsdom
 *
 * KAZI-1563 (kazispace-ui User journey 0.4): the next steps for learning English open Exam,
 * whatever path the server sends; "See your level" opens Form mode when the user has an exam.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

const getExamCatalogMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/exam-form/api', () => ({ getExamCatalog: () => getExamCatalogMock() }));

import { openAssessment } from '@/components/nba/nba-action-card';
import { EXAM_MODE_STORAGE_KEY } from '@/lib/exam-mode';
import { resolveNbaHref } from '@/lib/nba-routing';
import { visibleMissingMinimumFields } from '@/lib/profile-completion';
import { topLevelHref } from '@/lib/top-level-nav';

describe('KAZI-1563 next steps', () => {
  beforeEach(() => {
    window.localStorage.clear();
    getExamCatalogMock.mockReset();
  });

  it.each([
    ['start_assessment', '/spaces'],
    ['practice_weak_area', '/spaces'],
    ['continue_practice', '/somewhere-else'],
    ['return_to_practice', ''],
    ['use_pro_to_accelerate_results', '/billing'],
  ])('%s opens Exam (server path %s)', (type, redirect) => {
    expect(resolveNbaHref('zh', redirect, type)).toBe(topLevelHref('zh', 'exam'));
  });

  it('upgrade_to_unlock_more still opens the plan page', () => {
    expect(resolveNbaHref('en', '/billing', 'upgrade_to_unlock_more')).toBe('/en/subscription');
  });

  it('"See your level" opens Form mode when the user has an exam, Chat mode otherwise', async () => {
    const go = vi.fn();
    getExamCatalogMock.mockResolvedValue({ exams: ['ielts'], types: null });
    await openAssessment('/en/spaces', go);
    expect(window.localStorage.getItem(EXAM_MODE_STORAGE_KEY)).toBe('form');
    expect(go).toHaveBeenCalledWith('/en/spaces');

    getExamCatalogMock.mockResolvedValue({ exams: [], types: null });
    await openAssessment('/en/spaces', go);
    expect(window.localStorage.getItem(EXAM_MODE_STORAGE_KEY)).toBe('chat');

    getExamCatalogMock.mockRejectedValue(new Error('offline'));
    await openAssessment('/en/spaces', go);
    expect(window.localStorage.getItem(EXAM_MODE_STORAGE_KEY)).toBe('chat');
    expect(go).toHaveBeenCalledTimes(3);
  });

  it('weekly study time is no longer hidden as a missing field; the career fields still are', () => {
    expect(visibleMissingMinimumFields(['career_goal', 'target_role', 'weekly_hours_budget'])).toEqual([
      'weekly_hours_budget',
    ]);
  });

  it('the banner names weekly study time the way the field does, in every locale', async () => {
    for (const l of ['en', 'zh', 'ru', 'kk', 'uz']) {
      const m = (await import(`@/lib/i18n/${l}.json`)).default as {
        profile: { weeklyHoursLabel: string; missingFields: Record<string, string> };
      };
      expect(m.profile.missingFields.weekly_hours_budget).toBe(m.profile.weeklyHoursLabel);
    }
  });
});
