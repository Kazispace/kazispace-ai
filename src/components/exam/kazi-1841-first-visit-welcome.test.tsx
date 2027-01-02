/**
 * @vitest-environment jsdom
 *
 * KAZI-1841 — Exam's first-visit welcome (kazispace-ui Exam 0.33 "First visit · Welcome", D90).
 */
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getEnglishAbility = vi.hoisted(() => vi.fn());
const patchMe = vi.hoisted(() => vi.fn());
const loadExamCatalog = vi.hoisted(() => vi.fn());
const createSpace = vi.hoisted(() => vi.fn());
vi.mock('@/lib/english-api', () => ({ getEnglishAbility }));
vi.mock('@/lib/api-client', () => ({ patchMe, getMe: vi.fn() }));
vi.mock('@/lib/exam-form/api', () => ({ loadExamCatalog }));
vi.mock('@/lib/spaces-api', () => ({ createSpace }));

import { FirstVisitWelcome, firstWelcomeSeenKey } from '@/components/exam/first-visit-welcome';
import { readCurrentSet } from '@/lib/exam-form/model';
import { useAuthStore, useUIStore } from '@/lib/store';
import messages from '@/lib/i18n/en.json';
import type { User } from '@/types';

const base = { id: 'u1', displayName: 'A', preferencesUpdatedAt: 'T1', createdAt: '', updatedAt: '' } as User;
let container: HTMLDivElement;
let root: Root;
let onStarted: ReturnType<typeof vi.fn>;

const asks = (start_level: unknown) => getEnglishAbility.mockResolvedValue({ success: true, data: { start_level } });
const catalog = (exams: string[], targetExam: string | null = null) =>
  loadExamCatalog.mockResolvedValue({ kind: 'list', catalog: { exams, types: null, targetExam } });
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 10)));

async function render() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
          <FirstVisitWelcome locale="en" onStarted={onStarted} />
        </NextIntlClientProvider>
      </QueryClientProvider>
    )
  );
  await settle();
  await settle();
}
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;
const tap = async (id: string) => {
  act(() => q(id)!.click());
  await settle();
};
const choose = (id: string, value: string) => {
  const el = container.querySelector(`#${id}`) as HTMLSelectElement;
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  getEnglishAbility.mockReset();
  patchMe.mockReset();
  loadExamCatalog.mockReset();
  createSpace.mockReset();
  onStarted = vi.fn();
  catalog(['ielts', 'cet4', 'cet6', 'pet', 'fce']);
  createSpace.mockResolvedValue({ success: true, data: { id: 's1' } });
  useAuthStore.setState({ isLoggedIn: true, user: base });
  useUIStore.setState({ examWelcomeOpen: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useAuthStore.setState({ isLoggedIn: false, user: null });
});

describe('when it shows', () => {
  it('asked and not seen on this device ⇒ it shows, and the age pop-up is told to wait', async () => {
    asks({ value: null, ask: true });
    await render();
    expect(q('exam-first-welcome')).not.toBeNull();
    expect(useUIStore.getState().examWelcomeOpen).toBe(true);
    expect(q('exam-first-welcome')!.textContent).not.toMatch(/\b[ABC][12]\b/);
  });

  it.each([
    ['an older server', undefined],
    ['the switch off', null],
    ['answered or practised', { value: 'basic', ask: false }],
  ])('%s ⇒ nothing', async (_, start) => {
    asks(start);
    await render();
    expect(q('exam-first-welcome')).toBeNull();
    expect(useUIStore.getState().examWelcomeOpen).toBe(false);
  });

  it('already shown on this device ⇒ nothing, and the ability is not read', async () => {
    window.localStorage.setItem(firstWelcomeSeenKey('u1'), '1');
    asks({ value: null, ask: true });
    await render();
    expect(q('exam-first-welcome')).toBeNull();
    expect(getEnglishAbility).not.toHaveBeenCalled();
  });

  it('signed out ⇒ nothing', async () => {
    useAuthStore.setState({ isLoggedIn: false, user: null });
    asks({ value: null, ask: true });
    await render();
    expect(q('exam-first-welcome')).toBeNull();
  });
});

describe('Question 1: the exam', () => {
  it('the first four exams, More for the rest, and "Not decided yet" last', async () => {
    asks({ value: null, ask: true });
    await render();
    const names = () =>
      Array.from(container.querySelectorAll('[data-testid^="exam-first-welcome-exam-"]')).map((b) => b.textContent);
    expect(names()).toEqual(['IELTS', 'CET-4', 'CET-6', 'B1 Preliminary (PET)', 'Not decided yet']);
    await tap('exam-first-welcome-more');
    expect(names()).toEqual(['IELTS', 'CET-4', 'CET-6', 'B1 Preliminary (PET)', 'B2 First (FCE)', 'Not decided yet']);
    expect(q('exam-first-welcome-more')).toBeNull();
  });

  it('the target exam is selected to begin with, even past the first four', async () => {
    catalog(['ielts', 'cet4', 'cet6', 'pet', 'fce'], 'fce');
    asks({ value: null, ask: true });
    await render();
    expect(q('exam-first-welcome-exam-fce')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('an unreadable exam list still offers "Not decided yet"', async () => {
    loadExamCatalog.mockResolvedValue({ kind: 'failed', transportRetried: true });
    asks({ value: null, ask: true });
    await render();
    expect(q('exam-first-welcome-exam-undecided')).not.toBeNull();
  });
});

describe('Start', () => {
  it('needs an answer to every question shown', async () => {
    asks({ value: null, ask: true });
    await render();
    expect(q('exam-first-welcome-start')!.disabled).toBe(true);
    await tap('exam-first-welcome-exam-ielts');
    expect(q('exam-first-welcome-start')!.disabled).toBe(true);
    await tap('exam-first-welcome-level-basic');
    expect(q('exam-first-welcome-start')!.disabled).toBe(false);
  });

  it('Question 1 unanswered keeps Start disabled, even with the starting point chosen (#453 review P3-1)', async () => {
    asks({ value: null, ask: true });
    await render();
    await tap('exam-first-welcome-level-basic');
    expect(q('exam-first-welcome-start')!.disabled).toBe(true);
  });

  it('saves the answers in one PATCH, creates the first set and hands it over; remembered on this device', async () => {
    asks({ value: null, ask: true });
    patchMe.mockResolvedValue({ success: true, data: { ...base, preferencesUpdatedAt: 'T2' } });
    await render();
    await tap('exam-first-welcome-exam-cet4');
    await tap('exam-first-welcome-level-beginner');
    await tap('exam-first-welcome-start');
    expect(patchMe).toHaveBeenCalledTimes(1);
    expect(patchMe).toHaveBeenCalledWith({
      preferences: { english: { start_level: 'beginner', target_exam: 'cet4' } },
      preferences_updated_at: 'T1',
    });
    expect(createSpace).toHaveBeenCalledWith(expect.objectContaining({ template_id: 'exam_form' }));
    expect(onStarted).toHaveBeenCalledWith(expect.objectContaining({ spaceId: 's1', diagnostic: true }));
    expect(readCurrentSet()).toEqual(expect.objectContaining({ spaceId: 's1', diagnostic: true }));
    expect(window.localStorage.getItem(firstWelcomeSeenKey('u1'))).toBe('1');
    expect(q('exam-first-welcome')).toBeNull();
    expect(useUIStore.getState().examWelcomeOpen).toBe(false);
  });

  it('"Not decided yet" saves no target exam', async () => {
    asks({ value: null, ask: true });
    patchMe.mockResolvedValue({ success: true, data: base });
    await render();
    await tap('exam-first-welcome-exam-undecided');
    await tap('exam-first-welcome-level-fluent');
    await tap('exam-first-welcome-start');
    expect(patchMe.mock.calls[0][0].preferences).toEqual({ english: { start_level: 'fluent' } });
  });

  it('409 START_LEVEL_LOCKED ⇒ closes with no message and starts nothing', async () => {
    asks({ value: null, ask: true });
    patchMe.mockResolvedValue({ success: false, errorCode: 'START_LEVEL_LOCKED', status: 409 });
    await render();
    await tap('exam-first-welcome-exam-ielts');
    await tap('exam-first-welcome-level-basic');
    await tap('exam-first-welcome-start');
    expect(q('exam-first-welcome')).toBeNull();
    expect(createSpace).not.toHaveBeenCalled();
    expect(onStarted).not.toHaveBeenCalled();
  });

  it('any other failure keeps it open with the failed message', async () => {
    asks({ value: null, ask: true });
    patchMe.mockResolvedValue({ success: false, status: 500 });
    await render();
    await tap('exam-first-welcome-exam-ielts');
    await tap('exam-first-welcome-level-basic');
    await tap('exam-first-welcome-start');
    expect(q('exam-first-welcome-failed')!.textContent).toBe("That didn't save. Please try again.");
    expect(window.localStorage.getItem(firstWelcomeSeenKey('u1'))).toBeNull();
  });

  it('a 422 with no Question 3 shows the failed message, not a hidden birth-year error (#453 review P3-2)', async () => {
    asks({ value: null, ask: true });
    patchMe.mockResolvedValue({ success: false, status: 422, errorCode: 'VALIDATION_ERROR', error: 'Not accepted' });
    await render();
    await tap('exam-first-welcome-exam-ielts');
    await tap('exam-first-welcome-level-basic');
    await tap('exam-first-welcome-start');
    expect(q('exam-first-welcome-failed')!.textContent).toBe("That didn't save. Please try again.");
    expect(q('exam-first-welcome-birth-error')).toBeNull();
  });

  it('saved but the set was not created ⇒ Start again creates it without saving twice', async () => {
    asks({ value: null, ask: true });
    patchMe.mockResolvedValue({ success: true, data: base });
    createSpace.mockResolvedValueOnce({ success: false });
    await render();
    await tap('exam-first-welcome-exam-ielts');
    await tap('exam-first-welcome-level-basic');
    await tap('exam-first-welcome-start');
    expect(q('exam-first-welcome-failed')).not.toBeNull();
    await tap('exam-first-welcome-start');
    expect(patchMe).toHaveBeenCalledTimes(1);
    expect(createSpace).toHaveBeenCalledTimes(2);
    expect(onStarted).toHaveBeenCalledTimes(1);
  });
});

describe('Question 3: the birth year and month', () => {
  beforeEach(() => {
    useAuthStore.setState({ isLoggedIn: true, user: { ...base, needsAge: true } });
  });

  it('only when /me says needs_age; Start then needs it too', async () => {
    asks({ value: null, ask: true });
    await render();
    expect(q('exam-first-welcome-age')).not.toBeNull();
    expect(q('exam-first-welcome')!.textContent).toContain('Three questions');
    await tap('exam-first-welcome-exam-ielts');
    await tap('exam-first-welcome-level-basic');
    expect(q('exam-first-welcome-start')!.disabled).toBe(true);
    choose('exam-first-welcome-birth-year', '2000');
    choose('exam-first-welcome-birth-month', '5');
    await settle();
    expect(q('exam-first-welcome-start')!.disabled).toBe(false);
  });

  it('is saved in the same PATCH as the preferences', async () => {
    asks({ value: null, ask: true });
    patchMe.mockResolvedValue({ success: true, data: base });
    await render();
    await tap('exam-first-welcome-exam-ielts');
    await tap('exam-first-welcome-level-basic');
    choose('exam-first-welcome-birth-year', '2000');
    choose('exam-first-welcome-birth-month', '5');
    await settle();
    await tap('exam-first-welcome-start');
    expect(patchMe).toHaveBeenCalledTimes(1);
    expect(patchMe.mock.calls[0][0]).toEqual(
      expect.objectContaining({ birth_year_month: '2000-05', preferences: expect.any(Object) })
    );
  });

  it("the server's refusal shows under Question 3 and keeps the welcome open", async () => {
    asks({ value: null, ask: true });
    patchMe.mockResolvedValue({ success: false, status: 422, errorCode: 'VALIDATION_ERROR', error: 'Not accepted' });
    await render();
    await tap('exam-first-welcome-exam-ielts');
    await tap('exam-first-welcome-level-basic');
    choose('exam-first-welcome-birth-year', '2000');
    choose('exam-first-welcome-birth-month', '5');
    await settle();
    await tap('exam-first-welcome-start');
    expect(q('exam-first-welcome-birth-error')!.textContent).toBe('Not accepted');
    expect(q('exam-first-welcome')).not.toBeNull();
    expect(createSpace).not.toHaveBeenCalled();
  });

  it('not asked without needs_age', async () => {
    useAuthStore.setState({ isLoggedIn: true, user: base });
    asks({ value: null, ask: true });
    await render();
    expect(q('exam-first-welcome-age')).toBeNull();
  });
});

describe('Skip', () => {
  it('saves nothing, closes, and is remembered on this device', async () => {
    asks({ value: null, ask: true });
    await render();
    await tap('exam-first-welcome-skip');
    expect(patchMe).not.toHaveBeenCalled();
    expect(q('exam-first-welcome')).toBeNull();
    expect(window.localStorage.getItem(firstWelcomeSeenKey('u1'))).toBe('1');
  });
});
