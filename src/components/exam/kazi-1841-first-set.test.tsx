/**
 * @vitest-environment jsdom
 *
 * KAZI-1841 — the first set in Level Sprint (kazispace-ui Exam 0.33 "First visit · First set"): opened by the
 * welcome, started with ONE `et_form_diagnostic` turn, with its own title and progress above the card.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  canSendFirstTurn,
  clearCurrentSet,
  diagnosticTurn,
  readCurrentSet,
  writeCurrentSet,
  type CurrentSet,
} from '@/lib/exam-form/model';

const api = vi.hoisted(() => ({
  sets: [] as unknown[],
  sendSpaceTurn: vi.fn(),
  createSpace: vi.fn(),
  getSpace: vi.fn(),
  fetchChatHistory: vi.fn(),
  progress: null as null | ((answered: number, total: number) => void),
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    `${ns}.${key}${values ? JSON.stringify(values) : ''}`,
}));
vi.mock('@/lib/exam-form/api', async (orig) => ({
  createFocusSet: ((await orig()) as typeof import('@/lib/exam-form/api')).createFocusSet,
  loadExamCatalog: async () => ({ kind: 'list', catalog: { exams: ['ielts'], types: null, targetExam: null } }),
  listFormSets: async () => api.sets,
}));
vi.mock('@/lib/spaces-api', () => ({
  createSpace: (...a: unknown[]) => api.createSpace(...a),
  sendSpaceTurn: (...a: unknown[]) => api.sendSpaceTurn(...a),
  deleteSpace: vi.fn(),
  getSpace: (...a: unknown[]) => api.getSpace(...a),
}));
vi.mock('@/components/exam/today-practice-card', () => ({
  TodayPracticeCard: ({ onStarted }: { onStarted: (s: unknown) => void }) => (
    <button type="button" data-testid="today-stub" onClick={() => onStarted({ spaceId: 'sp_today', exam: 'ielts' })} />
  ),
}));
vi.mock('@/lib/api-client', () => ({ fetchChatHistory: (...a: unknown[]) => api.fetchChatHistory(...a) }));
vi.mock('@/components/clinic/markdown-content', () => ({
  MarkdownContent: ({ content }: { content: string }) => <p>{content}</p>,
}));
// The card is covered by its own tests; here it only marks where it sits.
vi.mock('@/components/exam/first-result-card', () => ({
  FirstResultCard: ({ spaceId, onPractise }: { spaceId: string; onPractise: (w: unknown) => void }) => (
    <button
      type="button"
      data-testid="first-result-stub"
      data-space={spaceId}
      onClick={() =>
        onPractise({ tag: 'articles', name: { zh: '冠词', en: 'Articles' }, start: { exam_type: 'ielts', message: '练冠词' } })
      }
    />
  ),
}));
vi.mock('@/components/english/envelope/et-form-block', () => ({
  EtFormBlock: ({ form, onSubmit, onObjectiveProgress }: {
    form: { kind: string };
    onSubmit?: (s: unknown) => void;
    onObjectiveProgress?: (answered: number, total: number) => void;
  }) => {
    api.progress = onObjectiveProgress ?? null;
    return (
      <button
        type="button"
        data-testid={`form-${form.kind}`}
        onClick={() => onSubmit?.({ display: 'answers', meta: { action_type: 'et_form_submit', form_id: 'et:objective_set:x' } })}
      />
    );
  },
}));

let ExamFormPanel: typeof import('./exam-form-panel').ExamFormPanel;
beforeAll(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  ({ ExamFormPanel } = await import('./exam-form-panel'));
});

const turnResponse = (kind: string | null) => ({
  success: true,
  data: { envelope: { reply: 'r', assistant_response: { content: 'r', meta: kind ? { form: {
    form_id: `et:${kind}:x`, kind, presentation: 'inline', control: 'objective_set', title: 't', options: [],
    items: [{ item_id: 'q1', item_kind: 'mcq', prompt_text: 'p', options: ['a', 'b'] }],
  } } : {} } } },
});

const first: CurrentSet = { spaceId: 'sp_first', name: 'Your first set · Grammar · Jan 2', diagnostic: true };
let root: Root | null = null;
let host: HTMLDivElement | null = null;
const flush = async () => {
  for (let i = 0; i < 3; i += 1) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
async function render(firstSet: CurrentSet | null) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<ExamFormPanel locale="en" firstSet={firstSet} />));
  await flush();
}
const q = (id: string) => host!.querySelector<HTMLElement>(`[data-testid="${id}"]`);

beforeEach(() => {
  clearCurrentSet();
  api.sets = [];
  api.progress = null;
  api.createSpace.mockReset().mockResolvedValue({ success: true, data: { id: 'sp_focus2' } });
  api.sendSpaceTurn.mockReset().mockResolvedValue(turnResponse('objective_set'));
  api.getSpace.mockReset().mockResolvedValue({ success: true, data: { master_session_id: 'sess' } });
  api.fetchChatHistory.mockReset().mockResolvedValue({ success: true, data: { messages: [] } });
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe('the first set', () => {
  it('its one start turn is 「练语法」 with et_form_diagnostic: no exam and no form id', () => {
    expect(diagnosticTurn()).toEqual({ message: '练语法', meta: { action_type: 'et_form_diagnostic' } });
  });

  it('is remembered with no exam, and can still send its first turn', () => {
    writeCurrentSet(first);
    expect(readCurrentSet()).toEqual(first);
    expect(canSendFirstTurn(first)).toBe(true);
    expect(canSendFirstTurn({ spaceId: 'x' })).toBe(false);
  });

  it('opens on its Practice screen and sends the diagnostic turn once', async () => {
    await render(first);
    expect(q('exam-form-practice')).not.toBeNull();
    expect(api.sendSpaceTurn).toHaveBeenCalledTimes(1);
    expect(api.sendSpaceTurn).toHaveBeenCalledWith('sp_first', diagnosticTurn());
    expect(host!.querySelector('h2')!.textContent).toBe('exam.first.set.title');
  });

  it('shows how many have an answer and the promise while the card is unanswered; not once it is marked', async () => {
    await render(first);
    await act(async () => api.progress!(3, 10));
    expect(q('exam-first-set-progress')!.textContent).toContain('exam.first.set.progress{"answered":3,"total":10}');
    expect(q('exam-first-set-progress')!.textContent).toContain('exam.first.set.promise');
    api.sendSpaceTurn.mockResolvedValueOnce(turnResponse(null));
    await act(async () => q('form-objective_set')!.click());
    await flush();
    expect(q('exam-first-set-progress')).toBeNull();
    expect(q('exam-form-done-back')).not.toBeNull();
  });

  it('once marked, the result card sits above the marking card, after the questions', async () => {
    await render(first);
    api.sendSpaceTurn.mockResolvedValueOnce(turnResponse(null));
    await act(async () => q('form-objective_set')!.click());
    await flush();
    const card = q('first-result-stub')!;
    expect(card.getAttribute('data-space')).toBe('sp_first');
    const turns = host!.querySelectorAll('[data-testid="exam-form-turn"]');
    expect(turns).toHaveLength(2);
    expect(turns[0].compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(turns[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the card's Practise this creates a set and opens it with its one focus turn", async () => {
    await render(first);
    api.sendSpaceTurn.mockResolvedValueOnce(turnResponse(null));
    await act(async () => q('form-objective_set')!.click());
    await flush();
    await act(async () => q('first-result-stub')!.click());
    await flush();
    expect(api.createSpace).toHaveBeenCalledWith(expect.objectContaining({ template_id: 'exam_form' }));
    expect(api.sendSpaceTurn).toHaveBeenLastCalledWith('sp_focus2', {
      message: '练冠词',
      meta: { action_type: 'et_form_preset', exam_type: 'ielts', focus_tag: 'articles' },
    });
    expect(readCurrentSet()).toEqual(expect.objectContaining({ spaceId: 'sp_focus2', focus: expect.any(Object) }));
    expect(q('first-result-stub')).toBeNull();
  });

  it('any other set ends as before, with no result card', async () => {
    writeCurrentSet({ spaceId: 'sp_other', exam: 'ielts', type: 'grammar' });
    await render({ spaceId: 'sp_other', exam: 'ielts', type: 'grammar' });
    api.sendSpaceTurn.mockResolvedValueOnce(turnResponse(null));
    await act(async () => q('form-objective_set')!.click());
    await flush();
    expect(q('first-result-stub')).toBeNull();
    expect(q('exam-form-done-back')).not.toBeNull();
  });

  it('a set on the weak point starts with ONE focus turn: its message, exam and tag, no form id', async () => {
    const focus = { spaceId: 'sp_focus', exam: 'ielts', name: 'IELTS · Articles', focus: { exam: 'ielts', tag: 'articles', message: 'practise articles' } };
    writeCurrentSet(focus);
    expect(readCurrentSet()).toEqual(focus);
    await render(focus);
    expect(api.sendSpaceTurn).toHaveBeenCalledTimes(1);
    expect(api.sendSpaceTurn).toHaveBeenCalledWith('sp_focus', {
      message: 'practise articles',
      meta: { action_type: 'et_form_preset', exam_type: 'ielts', focus_tag: 'articles' },
    });
  });

  it('a set already answered on the server shows its turns and sends nothing', async () => {
    api.fetchChatHistory.mockResolvedValue({
      success: true,
      data: { messages: [{ id: 'm1', role: 'assistant', content: 'r', ...turnResponse('objective_set').data.envelope }] },
    });
    await render(first);
    expect(api.sendSpaceTurn).not.toHaveBeenCalled();
  });

  it('any other set shows no first-set progress', async () => {
    writeCurrentSet({ spaceId: 'sp_other', exam: 'ielts', type: 'grammar', name: 'IELTS · Grammar' });
    await render({ spaceId: 'sp_other', exam: 'ielts', type: 'grammar', name: 'IELTS · Grammar' });
    expect(api.progress).toBeNull();
    expect(q('exam-first-set-progress')).toBeNull();
  });

  it('Level Sprint opens on its home page when nothing was handed over', async () => {
    await render(null);
    expect(q('exam-form-practice')).toBeNull();
    expect(api.sendSpaceTurn).not.toHaveBeenCalled();
  });

  it("Today's practice sits on the home page, and its Start opens the set's Practice screen", async () => {
    await render(null);
    expect(q('exam-form-home')!.contains(q('today-stub'))).toBe(true);
    await act(async () => q('today-stub')!.click());
    await flush();
    expect(q('exam-form-practice')).not.toBeNull();
  });

  it("Today's practice is not on the home page while a set is in progress", async () => {
    writeCurrentSet({ spaceId: 'sp_open', exam: 'ielts', type: 'grammar', name: 'IELTS · Grammar' });
    api.sets = [{ id: 'sp_open', name: 'IELTS · Grammar' }];
    api.fetchChatHistory.mockResolvedValue({ success: false });
    await render(null);
    expect(q('exam-form-in-progress')).not.toBeNull();
    expect(q('today-stub')).toBeNull();
  });
});
