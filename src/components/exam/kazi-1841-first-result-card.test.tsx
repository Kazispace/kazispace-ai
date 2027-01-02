/**
 * @vitest-environment jsdom
 *
 * KAZI-1841 — the first result card (kazispace-ui Exam 0.33 "First visit · Result card").
 */
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getEnglishAbility = vi.hoisted(() => vi.fn());
const patchMe = vi.hoisted(() => vi.fn());
const listFormSets = vi.hoisted(() => vi.fn());
const loadExamCatalog = vi.hoisted(() => vi.fn());
vi.mock('@/lib/english-api', () => ({ getEnglishAbility }));
vi.mock('@/lib/api-client', () => ({ patchMe, getMe: vi.fn() }));
vi.mock('@/lib/exam-form/api', () => ({ listFormSets, loadExamCatalog }));

import { FirstResultCard } from '@/components/exam/first-result-card';
import { useAuthStore } from '@/lib/store';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';
import { parseFormPoints, type FormPoint } from '@/lib/exam-form/model';
import type { User } from '@/types';

const user = { id: 'u1', displayName: 'A', preferencesUpdatedAt: 'T1', createdAt: '', updatedAt: '' } as User;
const weak: FormPoint = {
  tag: 'articles',
  name: { zh: '冠词', en: 'Articles' },
  start: { exam_type: 'ielts', message: '练冠词' },
};
const good: FormPoint = { tag: 'tenses', name: { zh: '时态', en: 'Tenses' }, start: null };

let container: HTMLDivElement;
let root: Root;
let onPractise: ReturnType<typeof vi.fn>;
let onPassport: ReturnType<typeof vi.fn>;

const ability = (over: Record<string, unknown>) =>
  getEnglishAbility.mockResolvedValue({
    success: true,
    data: {
      passport_levels: { grammar: 'B1' },
      passport_exam_terms: { exam: 'ielts', scale: 'ielts_band', grammar: '4.0–5.0' },
      practice_days: 1,
      ...over,
    },
  });
const set = (points: { good: FormPoint | null; weak: FormPoint | null }, result: unknown = { kind: 'score', correct: 7, total: 10 }) =>
  listFormSets.mockResolvedValue([{ id: 'sp1', form_result: result, form_points: points }]);
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 10)));

async function render(locale = 'en') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale={locale} messages={locale === 'zh' ? zh : en} timeZone="UTC">
          <FirstResultCard spaceId="sp1" locale={locale} onPractise={onPractise} onPassport={onPassport} />
        </NextIntlClientProvider>
      </QueryClientProvider>
    )
  );
  await settle();
  await settle();
}
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;
const text = (id: string) => q(id)?.textContent ?? null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  getEnglishAbility.mockReset();
  patchMe.mockReset();
  listFormSets.mockReset();
  loadExamCatalog.mockReset().mockResolvedValue({
    kind: 'list',
    catalog: { exams: ['ielts', 'cet4'], types: null, targetExam: null },
  });
  onPractise = vi.fn().mockResolvedValue(true);
  onPassport = vi.fn();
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

describe('the rows', () => {
  it('every row, in order, from the set and the passport', async () => {
    ability({});
    set({ good, weak });
    await render();
    expect(text('exam-first-result-score')).toBe('7 / 10');
    expect(container.querySelector('[data-tone="good"]')).not.toBeNull();
    expect(text('exam-first-result-level')).toContain('Your grammar is at about B1');
    expect(text('exam-first-result-level')).toContain('A first estimate');
    expect(text('exam-first-result-exam-level')).toBe('IELTS: about 4.0–5.0');
    expect(text('exam-first-result-good')).toContain('Tenses');
    expect(text('exam-first-result-weak')).toContain('Articles');
    expect(text('exam-first-result-saved')).toBe('Saved to your ability passport · day 1');
    expect(text('exam-first-result-tomorrow')).toBe("Tomorrow's questions will focus on Articles.");
    const order = Array.from(container.querySelectorAll('[data-testid^="exam-first-result-"]')).map((e) =>
      e.getAttribute('data-testid')
    );
    expect(order).toEqual([
      'exam-first-result-score',
      'exam-first-result-level',
      'exam-first-result-exam-level',
      'exam-first-result-good',
      'exam-first-result-weak',
      'exam-first-result-saved',
      'exam-first-result-tomorrow',
      'exam-first-result-practise',
      'exam-first-result-passport',
    ]);
  });

  it('the passport shows no grammar level yet ⇒ nothing about a level, and no exam question', async () => {
    ability({ passport_levels: { grammar: null }, passport_exam_terms: null });
    set({ good, weak });
    await render();
    expect(q('exam-first-result-level')).toBeNull();
    expect(q('exam-first-result-exam-level')).toBeNull();
    expect(q('exam-first-result-exam-question')).toBeNull();
    expect(loadExamCatalog).not.toHaveBeenCalled();
  });

  it('exam terms never show without the passport level', async () => {
    ability({ passport_levels: { grammar: null } });
    set({ good, weak });
    await render();
    expect(q('exam-first-result-exam-level')).toBeNull();
  });

  it('a level with no published mapping ⇒ the Level row without the exam one', async () => {
    ability({ passport_exam_terms: { exam: 'ielts', scale: 'ielts_band', grammar: null }, passport_levels: { grammar: 'A2' } });
    set({ good, weak });
    await render();
    expect(q('exam-first-result-level')).not.toBeNull();
    expect(q('exam-first-result-exam-level')).toBeNull();
  });

  it('a target exam with no published scale ⇒ neither the exam row nor the question', async () => {
    ability({ passport_exam_terms: null });
    loadExamCatalog.mockResolvedValue({ kind: 'list', catalog: { exams: ['cet4'], types: null, targetExam: 'cet4' } });
    set({ good, weak });
    await render();
    expect(q('exam-first-result-exam-level')).toBeNull();
    expect(q('exam-first-result-exam-question')).toBeNull();
  });

  it('points missing (a set marked before contract 2.28.0) ⇒ those rows and Practise this are left out', async () => {
    ability({});
    set({ good: null, weak: null });
    await render();
    expect(q('exam-first-result-good')).toBeNull();
    expect(q('exam-first-result-weak')).toBeNull();
    expect(q('exam-first-result-tomorrow')).toBeNull();
    expect(q('exam-first-result-practise')).toBeNull();
    expect(q('exam-first-result-passport')).not.toBeNull();
  });

  it('no practice day count ⇒ no Recorded row', async () => {
    ability({ practice_days: null });
    set({ good, weak });
    await render();
    expect(q('exam-first-result-saved')).toBeNull();
  });

  it('a practice day count of 0 ⇒ no Recorded row, not "day 0" (#454 review P3-1)', async () => {
    ability({ practice_days: 0 });
    set({ good, weak });
    await render();
    expect(q('exam-first-result-saved')).toBeNull();
  });

  it('a weak point whose start has an empty message cannot be started (#454 review P3-2)', async () => {
    const points = parseFormPoints({ good_point: null, weak_point: { ...weak, start: { exam_type: 'ielts', message: '' } } });
    expect(points.weak).toEqual({ ...weak, start: null });
    ability({});
    set(points);
    await render();
    expect(q('exam-first-result-weak')).not.toBeNull();
    expect(q('exam-first-result-practise')).toBeNull();
  });

  it('the names follow a Chinese interface', async () => {
    ability({});
    set({ good, weak });
    await render('zh');
    expect(text('exam-first-result-weak')).toContain('冠词');
    expect(text('exam-first-result-good')).toContain('时态');
  });
});

describe('no target exam', () => {
  it('asks the exam where its terms would be; the answer saves it and the row shows', async () => {
    ability({ passport_exam_terms: null });
    set({ good, weak });
    patchMe.mockResolvedValue({ success: true, data: user });
    await render();
    expect(q('exam-first-result-exam-question')).not.toBeNull();
    ability({});
    await act(async () => q('exam-first-result-exam-ielts')!.click());
    await settle();
    await settle();
    expect(patchMe).toHaveBeenCalledWith({
      preferences: { english: { target_exam: 'ielts' } },
      preferences_updated_at: 'T1',
    });
    expect(q('exam-first-result-exam-question')).toBeNull();
    expect(text('exam-first-result-exam-level')).toBe('IELTS: about 4.0–5.0');
  });
});

describe('the actions', () => {
  it('Practise this hands over the weak point; See my ability passport switches', async () => {
    ability({});
    set({ good, weak });
    await render();
    await act(async () => q('exam-first-result-practise')!.click());
    expect(onPractise).toHaveBeenCalledWith(weak);
    act(() => q('exam-first-result-passport')!.click());
    expect(onPassport).toHaveBeenCalledTimes(1);
  });

  it('a weak point that cannot be started ⇒ no Practise this', async () => {
    ability({});
    set({ good, weak: { ...weak, start: null } });
    await render();
    expect(q('exam-first-result-weak')).not.toBeNull();
    expect(q('exam-first-result-practise')).toBeNull();
  });

  it('a start that failed can be tapped again', async () => {
    ability({});
    set({ good, weak });
    onPractise.mockResolvedValueOnce(false);
    await render();
    await act(async () => q('exam-first-result-practise')!.click());
    await settle();
    expect(q('exam-first-result-practise')!.disabled).toBe(false);
  });
});
