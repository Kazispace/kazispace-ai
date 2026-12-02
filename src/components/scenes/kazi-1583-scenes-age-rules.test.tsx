/**
 * @vitest-environment jsdom
 *
 * KAZI-1583 — Scenario English's age rules on the scene list and the task card (kazispace-ui scenario-english.md
 * 0.10, Age rules). Every message is the server's text; the only copy key is the button `scenes.openMe`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  home: vi.fn(),
  ack: vi.fn(),
  start: vi.fn(),
  end: vi.fn(),
  unlock: vi.fn(),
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
  ackScenarioDisclaimer: m.ack,
  startScenario: m.start,
  sendScenarioEnd: m.end,
}));
vi.mock('@/lib/radio/live-session', () => ({ unlockLiveAudio: m.unlock }));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));

import { SceneList } from '@/components/scenes/scene-list';
import { TaskCard } from '@/components/scenes/task-card';
import { resetScenesVisit } from '@/components/scenes/use-scenes-home';
import { scenarioPauseOf, scenesAccessOf } from '@/lib/scenario/api';
import { scenesHref } from '@/lib/scenario/routes';
import { takeStartedScene } from '@/lib/scenario/session';
import type { ScenarioCard, ScenarioHome } from '@/types/scenario';

const CAFE: ScenarioCard = {
  key: 'cafe_order_a2',
  title_zh: '咖啡店点单',
  title_en: 'Ordering at a coffee shop',
  level: 'a2',
  can_do: 'Can order a drink and say how to pay.',
  role_name: 'the barista',
  learner_role: 'A customer at the counter.',
  goals: [
    { key: 'drink', text: '点一杯饮品，说清大小' },
    { key: 'here_or_go', text: '说清堂食还是外带' },
    { key: 'pay', text: '说怎么付款' },
  ],
  target_expressions: [
    { text: 'Could I have ...', goal: 'drink' },
    { text: 'For here, please.', goal: 'here_or_go' },
    { text: 'Can I pay by card?', goal: 'pay' },
    { text: "I'd like a large ...", goal: 'drink' },
  ],
  turns_max: 10,
};
const LIMITS = { record_max_ms: 72000, chunk_max_ms: 5000, chunks_max: 20 };
const HOME: ScenarioHome = {
  cards: [CAFE],
  last_results: {},
  sessions_left_today: 3,
  availability: { asr: true, tts: true, llm: true },
  disclaimer_acked: true,
  open_session_id: null,
  limits: LIMITS,
};
const ok = <T,>(data: T) => ({ success: true, status: 200, data });
/** `error` is what `apiRequest` makes of the answer's `message`: the server's own text. */
const fail = (status: number, errorCode: string, error: string) => ({ success: false, status, errorCode, error });
const NEED_AGE = '请先在「我的」里填写出生年月。';
const REST = '现在是休息时间，明早再来练。';
const USED = '今天的练习时间用完了，明天再来。';

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const click = async (el: Element | null) => {
  expect(el).not.toBeNull();
  await act(async () => (el as HTMLElement).click());
  await settle();
};
async function render(node: React.ReactNode) {
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  });
  await settle();
}
const mountList = (locale = 'zh') => render(<SceneList locale={locale} />);
const mountCard = (key = CAFE.key, locale = 'zh') => render(<TaskCard locale={locale} cardKey={key} />);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(m).forEach((f) => f.mockReset());
  m.home.mockResolvedValue(ok(HOME));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  resetScenesVisit();
  takeStartedScene();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('403 scenario_age_required: no birth year and month, or under 14', () => {
  it('the server\'s message in place of the list, and one action that opens Me', async () => {
    m.home.mockResolvedValue(fail(403, 'scenario_age_required', NEED_AGE));
    await mountList();
    expect(q('scenes-age-required')?.querySelector('p')?.textContent).toBe(NEED_AGE);
    const me = q('scenes-open-me') as HTMLAnchorElement;
    expect(me.textContent).toBe('scenes.openMe');
    expect(me.getAttribute('href')).toBe('/zh/mine');
    // Outlined, not filled: it is not this screen's primary action, and nothing here is an error.
    expect(me.className).toContain('border');
    expect(container.innerHTML).not.toMatch(/text-red|bg-red|destructive|danger/);
    // No scene list, no Start, no records; it is not the "coming soon" placeholder either.
    expect(q('scene-card')).toBeNull();
    expect(q('scenes-records-open')).toBeNull();
    expect(q('scenes-coming-soon')).toBeNull();
    expect(container.querySelectorAll('a, button')).toHaveLength(1);
  });

  it('is its own kind of access: another 403 is not read as it', () => {
    expect(scenesAccessOf(fail(403, 'scenario_age_required', NEED_AGE))).toBe('age_required');
    expect(scenesAccessOf(fail(403, 'scenario_refused', 'x'))).toBe('placeholder');
    expect(scenesAccessOf(fail(403, 'something_else', 'x'))).toBe('error');
  });

  it('a task card opened by its address goes back to the list', async () => {
    m.home.mockResolvedValue(fail(403, 'scenario_age_required', NEED_AGE));
    await mountCard();
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
    expect(q('scene-start')).toBeNull();
  });

  it('found when starting: the list reads its status again', async () => {
    m.start.mockResolvedValue(fail(403, 'scenario_age_required', NEED_AGE));
    await mountCard();
    await click(q('scene-start'));
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
    expect(m.home.mock.calls.length).toBeGreaterThan(1);
  });
});

describe('age_gate on GET scenario/home: 14 to 17, rest hours or the day\'s time used up', () => {
  it.each([
    ['night', REST],
    ['daily_cap', USED],
  ] as const)('%s: the message above the list; the list and the records stay', async (gate, text) => {
    m.home.mockResolvedValue(ok({ ...HOME, age_gate: gate, age_gate_message: text }));
    await mountList();
    expect(q('scenes-age-gate')?.textContent).toBe(text);
    expect(q('scene-card')).not.toBeNull();
    expect(q('scenes-records-open')).not.toBeNull();
    const html = container.innerHTML;
    expect(html.indexOf('scenes-age-gate')).toBeLessThan(html.indexOf('scene-card'));
    expect(html).not.toMatch(/text-red|bg-red|destructive|danger/);
  });

  it('no age_gate: nothing extra is drawn', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, age_gate: null, age_gate_message: null }));
    await mountList();
    expect(q('scenes-age-gate')).toBeNull();
    expect(q('scenes-age-required')).toBeNull();
  });

  it('the task card shows the message and Start is disabled', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, age_gate: 'night', age_gate_message: REST }));
    await mountCard();
    expect(q('scene-age-gate')?.textContent).toBe(REST);
    expect((q('scene-start') as HTMLButtonElement).disabled).toBe(true);
    await click(q('scene-start'));
    expect(m.start).not.toHaveBeenCalled();
  });
});

describe('403 on starting a scene', () => {
  it.each([
    ['scenario_rest_time', REST],
    ['scenario_daily_time_used', USED],
  ])('%s: back on the task card with the message; Start disabled', async (code, text) => {
    m.start.mockResolvedValue(fail(403, code, text));
    await mountCard();
    expect((q('scene-start') as HTMLButtonElement).disabled).toBe(false);
    await click(q('scene-start'));
    expect(q('scene-age-gate')?.textContent).toBe(text);
    expect((q('scene-start') as HTMLButtonElement).disabled).toBe(true);
    expect(m.replace).not.toHaveBeenCalled();
    expect(m.toast).not.toHaveBeenCalled();
  });

  it('names which pause a 403 is, and nothing for any other answer', () => {
    expect(scenarioPauseOf(fail(403, 'scenario_rest_time', REST))).toBe('night');
    expect(scenarioPauseOf(fail(403, 'scenario_daily_time_used', USED))).toBe('daily_cap');
    expect(scenarioPauseOf(fail(403, 'scenario_age_required', NEED_AGE))).toBeNull();
    expect(scenarioPauseOf(fail(409, 'scenario_rest_time', REST))).toBeNull();
  });
});

describe('When Start comes back', () => {
  it('the home is read again when the app returns to the foreground, and Start is enabled once age_gate is gone', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, age_gate: 'night', age_gate_message: REST }));
    await mountCard();
    expect((q('scene-start') as HTMLButtonElement).disabled).toBe(true);
    m.home.mockResolvedValue(ok(HOME));
    const before = m.home.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await settle();
    expect(m.home.mock.calls.length).toBeGreaterThan(before);
    expect(q('scene-age-gate')).toBeNull();
    expect((q('scene-start') as HTMLButtonElement).disabled).toBe(false);
  });

  it('the home is read again each time a Scenes screen comes into view', async () => {
    await mountList();
    const before = m.home.mock.calls.length;
    await mountCard();
    expect(m.home.mock.calls.length).toBeGreaterThan(before);
  });
});
