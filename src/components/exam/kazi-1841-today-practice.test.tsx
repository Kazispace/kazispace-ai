/**
 * @vitest-environment jsdom
 *
 * KAZI-1841 — Today's practice (kazispace-ui Exam 0.33 "Today's practice"), and `daily_practice` as a next step.
 */
import { act } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nba = vi.hoisted(() => ({ value: null as unknown }));
const createSpace = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/use-nba-action', () => ({ useNbaAction: () => ({ nba: nba.value, isLoading: false, refetch: vi.fn() }) }));
vi.mock('@/lib/spaces-api', () => ({ createSpace, normalizeSpaceSummary: (x: unknown) => x }));

import { TodayPracticeCard } from '@/components/exam/today-practice-card';
import { clearCurrentSet, parseDailyPractice, readCurrentSet, writeCurrentSet } from '@/lib/exam-form/model';
import { resolveNbaHref } from '@/lib/nba-routing';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

const weakPoint = { tag: 'grammar.preposition', name: { zh: '介词', en: 'Prepositions' }, start: { exam_type: 'ielts', message: '练介词' } };
const daily = (over: Record<string, unknown> = {}) => ({
  weak_point: weakPoint,
  size: 10,
  done_today: false,
  practice_days: 2,
  ...over,
});
const offer = (actionType: string, body: unknown = daily()) => {
  nba.value = {
    user_id: 1,
    hook_state: 'x',
    hook_state_label: 'Practising',
    next_best_action_key: actionType,
    next_best_action: { action_type: actionType, title: 't', description: 'd', redirect_url: '/spaces', daily_practice: body },
  };
};

let container: HTMLDivElement;
let root: Root;
let onStarted: ReturnType<typeof vi.fn>;

async function render(locale = 'en') {
  act(() =>
    root.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'zh' ? zh : en} timeZone="UTC">
        <TodayPracticeCard locale={locale} onStarted={onStarted} />
      </NextIntlClientProvider>
    )
  );
  await act(() => new Promise<void>((r) => setTimeout(r, 0)));
}
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;
const click = async (id: string) => {
  await act(async () => {
    q(id)!.click();
    await new Promise<void>((r) => setTimeout(r, 0));
  });
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  createSpace.mockReset();
  onStarted = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  clearCurrentSet();
});

describe("Today's practice card", () => {
  it('shows the weak point and the number of questions, with Start', async () => {
    offer('daily_practice');
    await render();
    expect(q('exam-today')).not.toBeNull();
    expect(container.querySelector('#exam-today-title')!.textContent).toBe("Today's practice");
    expect(q('exam-today-text')!.textContent).toBe('10 questions on Prepositions, from yesterday');
    expect(q('exam-today-start')!.textContent).toBe('Start');
  });

  it('names the weak point in Chinese for a Chinese interface', async () => {
    offer('daily_practice');
    await render('zh');
    expect(q('exam-today-text')!.textContent).toBe('针对昨天的「介词」，10 道题');
  });

  it('any other action type shows no card', async () => {
    for (const type of ['continue_practice', 'start_assessment', 'return_to_practice']) {
      offer(type);
      await render();
      expect(q('exam-today')).toBeNull();
    }
    nba.value = null;
    await render();
    expect(q('exam-today')).toBeNull();
  });

  it('an unreadable daily_practice shows no card', async () => {
    offer('daily_practice', { size: 10 });
    await render();
    expect(q('exam-today')).toBeNull();
  });

  it("today's set done: the day count, no Start", async () => {
    offer('daily_practice', daily({ done_today: true, practice_days: 3 }));
    await render();
    expect(q('exam-today-text')!.textContent).toBe('Done for today · day 3');
    expect(q('exam-today-start')).toBeNull();
  });

  it('no start for the weak point and not done: no card (it would offer nothing)', async () => {
    offer('daily_practice', daily({ weak_point: { ...weakPoint, start: null } }));
    await render();
    expect(q('exam-today')).toBeNull();
  });

  it('not shown while a set is in progress (Start would open a second one)', async () => {
    writeCurrentSet({ spaceId: 'open1', name: 'IELTS · Reading', exam: 'ielts', type: 'reading' });
    offer('daily_practice');
    await render();
    expect(q('exam-today')).toBeNull();
  });

  it('Start creates a set on the weak point and opens it with its focus', async () => {
    createSpace.mockResolvedValue({ success: true, data: { id: 'sp9' } });
    offer('daily_practice');
    await render();
    await click('exam-today-start');
    expect(createSpace).toHaveBeenCalledTimes(1);
    expect(createSpace.mock.calls[0][0]).toMatchObject({ template_id: 'exam_form' });
    expect(createSpace.mock.calls[0][0].name).toContain('Prepositions');
    const started = { spaceId: 'sp9', exam: 'ielts', focus: { exam: 'ielts', tag: 'grammar.preposition', message: '练介词' } };
    expect(onStarted).toHaveBeenCalledWith(expect.objectContaining(started));
    expect(readCurrentSet()).toMatchObject(started);
  });

  it('Start that fails shows the start error and can be tapped again', async () => {
    createSpace.mockResolvedValue({ success: false });
    offer('daily_practice');
    await render();
    await click('exam-today-start');
    expect(onStarted).not.toHaveBeenCalled();
    expect(q('exam-today-failed')).not.toBeNull();
    expect(q('exam-today-start')!.disabled).toBe(false);
  });
});

describe('daily_practice', () => {
  it('parses the server object', () => {
    expect(parseDailyPractice(daily())).toEqual({
      weak: weakPoint,
      size: 10,
      doneToday: false,
      practiceDays: 2,
    });
    expect(parseDailyPractice(null)).toBeNull();
    expect(parseDailyPractice(daily({ size: 0 }))).toBeNull();
  });

  it('as a next step, opens Exam whatever path the server sends', () => {
    expect(resolveNbaHref('en', '/spaces', 'daily_practice')).toBe(resolveNbaHref('en', '/spaces', 'continue_practice'));
  });
});
