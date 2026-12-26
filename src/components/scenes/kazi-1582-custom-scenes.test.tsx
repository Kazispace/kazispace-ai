/**
 * @vitest-environment jsdom
 *
 * KAZI-1582 — Scenario English custom scenes and the grade (kazispace-ui scenario-english.md 0.11,
 * Custom scenes · Grade).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  home: vi.fn(),
  end: vi.fn(),
  scenes: vi.fn(),
  draft: vi.fn(),
  card: vi.fn(),
  del: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: m.replace, push: m.push }) }));
vi.mock('@/lib/store', () => ({
  useUIStore: (select: (s: { showToast: typeof m.toast }) => unknown) => select({ showToast: m.toast }),
}));
vi.mock('@/lib/scenario/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/scenario/api')>()),
  getScenarioHome: m.home,
  sendScenarioEnd: m.end,
  getScenarioCustomScenes: m.scenes,
  postScenarioCustomDraft: m.draft,
  postScenarioCustomCard: m.card,
  deleteScenarioCustomCard: m.del,
}));
vi.mock('@/lib/radio/live-session', () => ({ unlockLiveAudio: vi.fn() }));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));

import { badgeKey } from '@/components/scenes/result-badge';
import { SceneCustom } from '@/components/scenes/scene-custom';
import { SceneList } from '@/components/scenes/scene-list';
import { TaskCard } from '@/components/scenes/task-card';
import { resetScenesVisit } from '@/components/scenes/use-scenes-home';
import { isCustomSceneKey } from '@/lib/scenario/api';
import { sceneCardHref, sceneCustomHref, scenesHref } from '@/lib/scenario/routes';
import { isTopLevelScreen } from '@/lib/top-level-nav';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';
import type { ScenarioCard, ScenarioCustomDraft, ScenarioCustomScenes, ScenarioHome } from '@/types/scenario';

const CAFE: ScenarioCard = {
  key: 'cafe_order_a2',
  title_zh: '咖啡店点单',
  title_en: 'Ordering at a coffee shop',
  level: 'a2',
  can_do: 'Can order a drink.',
  role_name: 'the barista',
  learner_role: 'A customer.',
  goals: [{ key: 'drink', text: '点一杯饮品' }],
  target_expressions: [{ text: 'Could I have ...', goal: 'drink' }],
  turns_max: 10,
};
const MINE: ScenarioCard = {
  ...CAFE,
  key: 'cu_0123456789abcdef01234567',
  title_zh: '餐厅订位点餐',
  title_en: 'Booking a table',
  goals: [
    { key: 'task1', text: '订一张两人桌' },
    { key: 'task2', text: '问有没有素食' },
  ],
  target_expressions: [{ text: 'A table for two, please.', goal: 'task1' }],
};
const home = (custom: ScenarioHome['custom'], more: Partial<ScenarioHome> = {}): ScenarioHome => ({
  cards: [CAFE],
  last_results: {},
  sessions_left_today: 3,
  availability: { asr: true, tts: true, llm: true },
  disclaimer_acked: true,
  open_session_id: null,
  limits: { record_max_ms: 72000, chunk_max_ms: 5000, chunks_max: 20 },
  custom,
  ...more,
});
const OPEN = { enabled: true, cards: [MINE], drafts_left_today: 9 };
const CATALOG: ScenarioCustomScenes = {
  scenes: [
    { key: 'restaurant', title_zh: '餐厅', title_en: 'Restaurant', role_name: 'the server', situations: ['订位', '点餐'] },
    { key: 'hotel', title_zh: '酒店', title_en: 'Hotel', role_name: 'the receptionist', situations: ['入住'] },
  ],
  levels: ['a2', 'b1', 'b2'],
};
const DRAFT: ScenarioCustomDraft = {
  draft_id: MINE.key,
  scene: 'restaurant',
  level: 'a2',
  title_zh: '餐厅订位点餐',
  title_en: 'Booking a table',
  role_name: 'the server',
  learner_role: 'A guest.',
  tasks: [1, 2, 3, 4].map((n) => ({ n, text: `任务${n}` })),
  pick_min: 1,
  pick_max: 4,
};
const ok = <T,>(data: T) => ({ success: true, status: 200, data });
const fail = (status: number, errorCode?: string) => ({ success: false, status, errorCode, error: errorCode ?? 'x' });

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const qa = (id: string) => Array.from(container.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  await act(async () => (el as HTMLElement).click());
  await settle();
};
async function render(node: React.ReactNode) {
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  });
  await settle();
}
const mountMake = () => render(<SceneCustom locale="zh" />);
/** Steps 1 and 2 answered with the first setting and its first suggestion. */
async function toDraft() {
  await mountMake();
  await click(qa('scene-custom-scene')[0]);
  await click(qa('scene-custom-situation')[0]);
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(m).forEach((f) => f.mockReset());
  m.home.mockResolvedValue(ok(home(OPEN)));
  m.scenes.mockResolvedValue(ok(CATALOG));
  m.draft.mockResolvedValue(ok(DRAFT));
  m.card.mockResolvedValue(ok({ card: MINE }));
  m.del.mockResolvedValue({ success: true, status: 204 });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  resetScenesVisit();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('On the scene list', () => {
  it('open: the way in above the cards, and "My scenes" under them', async () => {
    await render(<SceneList locale="zh" />);
    expect(q('scenes-custom-open')?.getAttribute('href')).toBe(sceneCustomHref('zh'));
    // KAZI-1744 (0.15): a card that says what it is for: an icon, the title, the pitch and the example, named by title + pitch.
    const open = q('scenes-custom-open');
    expect(Array.from(open?.querySelectorAll('span > span') ?? [], (e) => e.textContent)).toEqual([
      'scenes.custom.open',
      'scenes.custom.pitch',
      'scenes.custom.example',
    ]);
    expect(open?.getAttribute('aria-label')).toBe('scenes.custom.open scenes.custom.pitch');
    expect(q('scenes-custom-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(q('scenes-custom-icon')?.querySelector('svg')?.getAttribute('class')).toContain('lucide-wand-sparkles');
    const mine = q('scenes-custom-mine');
    expect(mine?.querySelector('h2')?.textContent).toBe('scenes.custom.mine');
    expect(mine?.querySelector('[data-testid="scene-card"]')?.getAttribute('href')).toBe(sceneCardHref('zh', MINE.key));
    // the way in comes before the first scene card
    const all = Array.from(container.querySelectorAll('[data-testid="scenes-custom-open"], [data-testid="scene-card"]'));
    expect(all[0].getAttribute('data-testid')).toBe('scenes-custom-open');
  });

  it.each([
    ['absent', undefined],
    ['null', null],
    ['not enabled', { enabled: false, cards: [MINE], drafts_left_today: 0 }],
  ])('custom %s: nothing of it is drawn', async (_n, custom) => {
    m.home.mockResolvedValue(ok(home(custom)));
    await render(<SceneList locale="zh" />);
    expect(q('scenes-custom-open')).toBeNull();
    expect(q('scenes-custom-mine')).toBeNull();
    expect(qa('scene-card')).toHaveLength(1);
  });

  it('open with no scene of either kind: the way in, not the empty line', async () => {
    m.home.mockResolvedValue(ok(home({ enabled: true, cards: [], drafts_left_today: 10 }, { cards: [] })));
    await render(<SceneList locale="zh" />);
    expect(q('scenes-empty')).toBeNull();
    expect(q('scenes-custom-open')).not.toBeNull();
    expect(q('scenes-custom-mine')).toBeNull();
  });

  it('the making screen is a sub-screen: no tab bar', () => {
    expect(isTopLevelScreen(sceneCustomHref('zh'), 'zh')).toBe(false);
    expect(isTopLevelScreen(scenesHref('zh'), 'zh')).toBe(true);
  });
});

describe('Grade', () => {
  it('the badge shows the grade label where there is a grade, else the result label', () => {
    expect(badgeKey('not_done', 'good')).toBe('grade.good');
    expect(badgeKey('passed', 'excellent')).toBe('grade.excellent');
    expect(badgeKey('cannot_judge', 'needs_work')).toBe('grade.needsWork');
    expect(badgeKey('not_done', null)).toBe('result.notDone');
    expect(badgeKey('passed')).toBe('result.passed');
  });

  it('"last time" on a card carries it', async () => {
    m.home.mockResolvedValue(
      ok(home(OPEN, { last_results: { [MINE.key]: { result: 'not_done', grade: 'good', goals_met: 1, goals_total: 2, at: '2026-12-04T10:00:00Z' } } }))
    );
    await render(<SceneList locale="zh" />);
    const badge = q('scene-card-result');
    expect(badge?.textContent).toBe('scenes.grade.good');
    expect(badge?.getAttribute('data-grade')).toBe('good');
  });

  it('the copy exists in the source language and in Chinese', () => {
    expect(en.scenes.grade).toEqual({ excellent: 'Excellent', good: 'Good', needsWork: 'Needs work' });
    expect(zh.scenes.grade).toEqual({ excellent: '优秀', good: '良好', needsWork: '还得练练' });
    expect(Object.keys(zh.scenes.custom).sort()).toEqual(Object.keys(en.scenes.custom).sort());
  });
});

describe('Making a scene', () => {
  it('each step is shown after the one before', async () => {
    await mountMake();
    // KAZI-1744 (0.15): the pitch under the title, the same line as on the scene list's card.
    expect(q('scene-custom-pitch')?.textContent).toBe('scenes.custom.pitch');
    expect(qa('scene-custom-scene')).toHaveLength(2);
    expect(q('scene-custom-step2')).toBeNull();
    await click(qa('scene-custom-scene')[0]);
    expect(qa('scene-custom-situation').map((b) => b.textContent)).toEqual(['订位', '点餐']);
    expect((q('scene-custom-draft') as HTMLButtonElement).disabled).toBe(true); // nothing chosen or typed yet
    expect(q('scene-custom-step3')).toBeNull();
    await click(qa('scene-custom-situation')[0]);
    expect((q('scene-custom-own') as HTMLInputElement).value).toBe('订位');
    expect((q('scene-custom-draft') as HTMLButtonElement).disabled).toBe(false);
  });

  it('a draft: four tasks, none ticked; Make needs a tick; the card opens in this screen\'s place', async () => {
    await toDraft();
    await click(qa('scene-custom-level-option')[1]);
    await click(q('scene-custom-draft'));
    expect(m.draft).toHaveBeenCalledWith({ scene: 'restaurant', situation: '订位', level: 'b1' });
    const boxes = qa('scene-custom-task') as HTMLInputElement[];
    expect(boxes).toHaveLength(4);
    expect(boxes.some((b) => b.checked)).toBe(false);
    expect((q('scene-custom-make') as HTMLButtonElement).disabled).toBe(true);
    expect(q('scene-custom-ai-note')?.textContent).toBe('scenes.custom.aiNote');
    await click(boxes[2]);
    await click(boxes[0]);
    await click(q('scene-custom-make'));
    expect(m.card).toHaveBeenCalledWith(DRAFT.draft_id, [1, 3]);
    expect(m.replace).toHaveBeenCalledWith(sceneCardHref('zh', MINE.key));
  });

  it('changing an answer removes the draft', async () => {
    await toDraft();
    await click(q('scene-custom-draft'));
    expect(q('scene-custom-step3')).not.toBeNull();
    await click(qa('scene-custom-situation')[1]);
    expect(q('scene-custom-step3')).toBeNull();
    expect(q('scene-custom-draft')).not.toBeNull();
  });

  it.each([
    ['409 scenario_custom_limit', fail(409, 'scenario_custom_limit'), 'limit', 'scenes.custom.limit'],
    ['502 scenario_custom_failed', fail(502, 'scenario_custom_failed'), 'failed', 'scenes.custom.failed'],
    ['422', fail(422, 'scenario_invalid'), 'failed', 'scenes.custom.failed'],
    ['503', fail(503, 'scenario_unavailable'), 'unavailable', 'scenes.unavailable'],
  ])('a draft answered %s', async (_n, answer, note, text) => {
    m.draft.mockResolvedValue(answer);
    await toDraft();
    await click(q('scene-custom-draft'));
    expect(q('scene-custom-note')?.getAttribute('data-note')).toBe(note);
    // 503 comes with `states.retry`, which asks for the draft again; the other answers have no button.
    const retry = q('scene-custom-retry');
    expect(q('scene-custom-note')?.textContent).toBe(text); // the button sits after the alert, not in it
    expect(Boolean(retry)).toBe(note === 'unavailable');
    if (retry) {
      const before = m.draft.mock.calls.length;
      await click(retry);
      expect(m.draft.mock.calls.length).toBe(before + 1);
    }
    expect(q('scene-custom-step3')).toBeNull();
    expect(m.replace).not.toHaveBeenCalled();
  });

  it('403 scenario_custom_off: back to the list', async () => {
    m.draft.mockResolvedValue(fail(403, 'scenario_custom_off'));
    await toDraft();
    await click(q('scene-custom-draft'));
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
  });

  it('a draft that is gone when the card is made: step 3 goes', async () => {
    m.card.mockResolvedValue(fail(409, 'scenario_custom_not_found'));
    await toDraft();
    await click(q('scene-custom-draft'));
    await click(qa('scene-custom-task')[0]);
    await click(q('scene-custom-make'));
    expect(q('scene-custom-step3')).toBeNull();
    expect(q('scene-custom-note')?.textContent).toBe('scenes.custom.failed');
  });

  it('no drafts left today: the line, and the action disabled', async () => {
    m.home.mockResolvedValue(ok(home({ enabled: true, cards: [], drafts_left_today: 0 })));
    await toDraft();
    expect((q('scene-custom-draft') as HTMLButtonElement).disabled).toBe(true);
    expect(q('scene-custom-none-left')?.textContent).toBe('scenes.custom.limit');
    expect(m.draft).not.toHaveBeenCalled();
  });

  it('custom scenes not open: back to the list, nothing asked', async () => {
    m.home.mockResolvedValue(ok(home({ enabled: false, cards: [], drafts_left_today: 0 })));
    await mountMake();
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
    expect(m.scenes).not.toHaveBeenCalled();
  });

  it('the settings cannot be read: an error with retry', async () => {
    m.scenes.mockResolvedValueOnce(fail(500));
    await mountMake();
    expect(q('scene-custom-error')).not.toBeNull();
    await click(q('scene-custom-error')?.querySelector('button'));
    expect(qa('scene-custom-scene')).toHaveLength(2);
  });
});

describe("A custom scene's task card", () => {
  it('is found among the user\'s own cards and can be deleted after a confirmation', async () => {
    await render(<TaskCard locale="zh" cardKey={MINE.key} />);
    expect(container.querySelector('h1')?.textContent).toBe(MINE.title_zh);
    expect(q('scene-start')).not.toBeNull();
    await click(q('scene-custom-delete'));
    expect(m.del).not.toHaveBeenCalled();
    const yes = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'scenes.custom.deleteYes');
    await click(yes);
    expect(m.del).toHaveBeenCalledWith(MINE.key);
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
  });

  it('a preset scene has no delete', async () => {
    await render(<TaskCard locale="zh" cardKey={CAFE.key} />);
    expect(q('scene-custom-delete')).toBeNull();
    expect([isCustomSceneKey(MINE.key), isCustomSceneKey(CAFE.key)]).toEqual([true, false]);
  });
});

describe('KAZI-1582 review R1: the grade badge has no mark', () => {
  it('draws no icon with a grade, and the result mark without one', async () => {
    const { ResultBadge } = await import('./result-badge');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const graded = renderToStaticMarkup(<ResultBadge result="cannot_judge" grade="needs_work" label="x" testId="b" />);
    expect(graded).not.toContain('<svg');
    const plain = renderToStaticMarkup(<ResultBadge result="passed" grade={null} label="x" testId="b" />);
    expect(plain).toContain('<svg');
  });
});
