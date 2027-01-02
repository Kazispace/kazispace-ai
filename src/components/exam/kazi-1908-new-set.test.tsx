/**
 * @vitest-environment jsdom
 *
 * KAZI-1908 — Exam 0.34, "The set ends" · New set. The session user, 2027-01-02, quoted as written (browser test of
 * Level Sprint, circling the marking's last line 「回复「再来一组」继续练习。」): "话红圈的部分没有链接，或者button ,
 * 用户不知道怎么回复，要么改文案，要么加链接或者按钮". They chose "Button + drop the line (Recommended)".
 *
 * New set starts another set the way this one was started: a new `exam_form` space and its one first turn. It never
 * sends 「再来一组」 into the finished set's conversation. It does not show after the first set, or for a set this
 * device did not start.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { againSet, clearCurrentSet, readCurrentSet, redatedName, type CurrentSet } from '@/lib/exam-form/model';

const api = vi.hoisted(() => ({
  createSpace: vi.fn(),
  sendSpaceTurn: vi.fn(),
  getSpace: vi.fn(),
  fetchChatHistory: vi.fn(),
}));

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/lib/exam-form/api', async (orig) => {
  const real = (await orig()) as typeof import('@/lib/exam-form/api');
  return {
    createAgainSet: real.createAgainSet,
    createFocusSet: real.createFocusSet,
    loadExamCatalog: async () => ({ kind: 'list', catalog: { exams: ['cet4'], types: null, targetExam: null } }),
    listFormSets: async () => [],
  };
});
vi.mock('@/lib/spaces-api', () => ({
  createSpace: (...a: unknown[]) => api.createSpace(...a),
  sendSpaceTurn: (...a: unknown[]) => api.sendSpaceTurn(...a),
  deleteSpace: vi.fn(),
  getSpace: (...a: unknown[]) => api.getSpace(...a),
}));
vi.mock('@/components/exam/today-practice-card', () => ({ TodayPracticeCard: () => null }));
vi.mock('@/components/exam/first-result-card', () => ({
  FirstResultCard: () => <div data-testid="first-result-stub" />,
}));
vi.mock('@/lib/api-client', () => ({ fetchChatHistory: (...a: unknown[]) => api.fetchChatHistory(...a) }));
vi.mock('@/components/clinic/markdown-content', () => ({
  MarkdownContent: ({ content }: { content: string }) => <p>{content}</p>,
}));
vi.mock('@/components/english/envelope/et-form-block', () => ({
  EtFormBlock: ({ form, onSubmit }: { form: { kind: string }; onSubmit?: (s: unknown) => void }) => (
    <button
      type="button"
      data-testid={`form-${form.kind}`}
      onClick={() => onSubmit?.({ display: 'answers', meta: { action_type: 'et_form_submit', form_id: 'et:objective_set:x' } })}
    />
  ),
}));

let ExamFormPanel: typeof import('./exam-form-panel').ExamFormPanel;

beforeAll(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  ({ ExamFormPanel } = await import('./exam-form-panel'));
});

const turnResponse = (kind: string | null, text = 'reply') => ({
  success: true,
  data: { envelope: { reply: text, assistant_response: { content: text, meta: kind ? { form: {
    form_id: `et:${kind}:x`, kind, presentation: 'inline', control: 'objective_set', title: 't', options: [],
    items: [{ item_id: 'q1', item_kind: 'mcq', prompt_text: 'p', options: ['a', 'b'] }],
  } } : {} } } },
});

const settle = () => act(async () => {
  for (let i = 0; i < 3; i += 1) await new Promise((r) => setTimeout(r, 0));
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const q = (id: string) => host!.querySelector<HTMLElement>(`[data-testid="${id}"]`);

async function render(firstSet: CurrentSet | null = null) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<ExamFormPanel locale="zh" firstSet={firstSet} />);
  });
  await settle();
}

/** Answer the set on screen and let the marking come back (the reply has no answer form ⇒ the set ends). */
async function finish() {
  await act(async () => {
    q('form-objective_set')!.click();
  });
  await settle();
}

beforeEach(() => {
  clearCurrentSet();
  api.createSpace.mockReset()
    .mockResolvedValueOnce({ success: true, data: { id: 'sp_one' } })
    .mockResolvedValueOnce({ success: true, data: { id: 'sp_two' } });
  api.sendSpaceTurn.mockReset()
    .mockResolvedValueOnce(turnResponse('objective_set'))
    .mockResolvedValueOnce(turnResponse(null, '**本组得分：3 / 5。**'))
    .mockResolvedValueOnce(turnResponse('objective_set', 'second set'));
  api.getSpace.mockReset().mockResolvedValue({ success: true, data: { master_session_id: 'sess' } });
  api.fetchChatHistory.mockReset().mockResolvedValue({ success: true, data: { messages: [] } });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe('againSet / redatedName', () => {
  it('repeats the same start, or nothing for the first set and a set this device did not start', () => {
    expect(againSet({ spaceId: 's', exam: 'cet4', type: 'grammar' })).toEqual({ exam: 'cet4', type: 'grammar' });
    const focus = { exam: 'ielts', tag: 'grammar.article', message: '练冠词' };
    expect(againSet({ spaceId: 's', exam: 'ielts', focus })).toEqual({ exam: 'ielts', focus });
    expect(againSet({ spaceId: 's', diagnostic: true })).toBeNull();
    expect(againSet({ spaceId: 's', name: 'CET-4 · 语法 · 1月1日' })).toBeNull();
    expect(againSet({ spaceId: 's', exam: 'cet4' })).toBeNull();
  });

  it('keeps the exam and point of a name and puts in the new day', () => {
    const when = new Date('2027-01-02T12:00:00Z');
    expect(redatedName('雅思 · 冠词 · 12月30日', 'zh', when)).toMatch(/^雅思 · 冠词 · 1月[23]日$/);
    expect(redatedName('雅思 · 冠词', 'zh', when)).toMatch(/^雅思 · 冠词 · 1月[23]日$/);
  });
});

describe('New set at the end of a set', () => {
  it('starts the same exam and problem type in a new conversation, with its one preset turn', async () => {
    await render();
    await act(async () => {
      q('exam-form-start-cet4-grammar')!.click();
    });
    await settle();
    expect(q('exam-form-again')).toBeNull(); // not while the set is open
    await finish();
    expect(q('exam-form-again')?.textContent).toBe('again');
    expect(q('exam-form-done-back')?.textContent).toBe('backToList');
    await act(async () => {
      q('exam-form-again')!.click();
    });
    await settle();
    expect(api.createSpace).toHaveBeenCalledTimes(2);
    expect(api.createSpace.mock.calls[1][0]).toMatchObject({ template_id: 'exam_form' });
    expect(api.createSpace.mock.calls[1][0].name).toMatch(/^exams\.cet4 · types\.grammar · /);
    expect(api.sendSpaceTurn).toHaveBeenCalledTimes(3);
    expect(api.sendSpaceTurn.mock.calls[2]).toEqual([
      'sp_two', { message: '练语法', meta: { action_type: 'et_form_preset', exam_type: 'cet4' } },
    ]);
    // ⛔ 「再来一组」 into the finished set's conversation (two sets in one conversation).
    for (const [, turn] of api.sendSpaceTurn.mock.calls) {
      expect((turn as { message: string }).message).not.toContain('再来一组');
    }
    expect(api.sendSpaceTurn.mock.calls.filter(([id]) => id === 'sp_one')).toHaveLength(2);
    expect(readCurrentSet()).toMatchObject({ spaceId: 'sp_two', exam: 'cet4', type: 'grammar' });
    expect(host!.textContent).toContain('second set');
    expect(q('exam-form-again')).toBeNull(); // the new set is open
  });

  it('a set on a weak point starts another one on the same point, with the same turn', async () => {
    const focus = { exam: 'ielts', tag: 'grammar.article', message: '练冠词' };
    api.createSpace.mockReset().mockResolvedValueOnce({ success: true, data: { id: 'sp_two' } });
    await render({ spaceId: 'sp_one', name: '雅思 · 冠词 · 12月30日', exam: 'ielts', focus });
    await finish();
    await act(async () => {
      q('exam-form-again')!.click();
    });
    await settle();
    expect(api.createSpace).toHaveBeenCalledTimes(1);
    expect(api.createSpace.mock.calls[0][0].name).toMatch(/^雅思 · 冠词 · /);
    expect(api.createSpace.mock.calls[0][0].name).not.toContain('12月30日');
    expect(api.sendSpaceTurn.mock.calls[2]).toEqual([
      'sp_two', { message: '练冠词', meta: { action_type: 'et_form_preset', exam_type: 'ielts', focus_tag: 'grammar.article' } },
    ]);
    expect(readCurrentSet()).toMatchObject({ spaceId: 'sp_two', focus });
  });

  it('is not shown after the first set (its result card offers Practise this)', async () => {
    await render({ spaceId: 'sp_first', diagnostic: true });
    await finish();
    expect(q('first-result-stub')).not.toBeNull();
    expect(q('exam-form-done-back')).not.toBeNull();
    expect(q('exam-form-again')).toBeNull();
  });

  it('is not shown for a set this device did not start', async () => {
    api.fetchChatHistory.mockResolvedValue({ success: true, data: { messages: [
      { id: 'm1', role: 'assistant', content: 'q', ...turnResponse('objective_set', 'q').data.envelope },
    ] } });
    api.sendSpaceTurn.mockReset().mockResolvedValueOnce(turnResponse(null, '**本组得分：3 / 5。**'));
    await render({ spaceId: 'sp_elsewhere', name: 'CET-4 · 语法 · 1月1日' });
    await finish();
    expect(q('exam-form-done-back')).not.toBeNull();
    expect(q('exam-form-again')).toBeNull();
  });

  it('a failed start shows startFailed and keeps the finished set on screen', async () => {
    api.createSpace.mockReset()
      .mockResolvedValueOnce({ success: true, data: { id: 'sp_one' } })
      .mockResolvedValueOnce({ success: false, error: 'x' });
    await render();
    await act(async () => {
      q('exam-form-start-cet4-grammar')!.click();
    });
    await settle();
    await finish();
    await act(async () => {
      q('exam-form-again')!.click();
    });
    await settle();
    expect(host!.querySelector('[role="alert"]')?.textContent).toBe('startFailed');
    expect(api.sendSpaceTurn).toHaveBeenCalledTimes(2);
    expect(q('exam-form-again')).not.toBeNull();
    expect(readCurrentSet()).toBeNull();
  });
});
