/**
 * @vitest-environment jsdom
 *
 * KAZI-1502 F-1, slice 1 — Scenario English's scene list and task card (kazispace-ui scenario-english.md 0.1,
 * Who sees it · Screens and back · The scene list · The task card · The disclaimer · Starting a scene).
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
import { scenesAccessOf } from '@/lib/scenario/api';
import { isScenarioLocale, sceneCardHref, scenePlayHref, scenesHref } from '@/lib/scenario/routes';
import { takeStartedScene } from '@/lib/scenario/session';
import { lightLookClasses } from '@/components/scenes/scenes-look.test-utils';
import { isTopLevelScreen, resolveTopLevelDestination } from '@/lib/top-level-nav';
import type { ScenarioCard, ScenarioHome, ScenarioSession } from '@/types/scenario';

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
const MEETING: ScenarioCard = { ...CAFE, key: 'team_meeting_b1', title_zh: '工作会议', level: 'b1', turns_max: 8 };
const LIMITS = { record_max_ms: 72000, chunk_max_ms: 5000, chunks_max: 20 };
const HOME: ScenarioHome = {
  cards: [CAFE, MEETING],
  last_results: { team_meeting_b1: { result: 'not_done', goals_met: 2, goals_total: 3, at: '2026-11-29T10:00:00Z' } },
  sessions_left_today: 3,
  availability: { asr: true, tts: true, llm: true },
  disclaimer_acked: true,
  open_session_id: null,
  limits: LIMITS,
};
const SESSION: ScenarioSession = { session_id: 'ss1', status: 'talking', card: CAFE, opening: [], limits: LIMITS };
const ok = <T,>(data: T) => ({ success: true, status: 200, data });
const fail = (status: number, errorCode?: string) => ({ success: false, status, errorCode, error: errorCode ?? 'x' });

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const qa = (id: string) => Array.from(container.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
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

describe('Who sees it', () => {
  it.each([
    ['switched off (404)', fail(404)],
    ['not open to this user (403 scenario_refused)', fail(403, 'scenario_refused')],
  ])('%s: the placeholder, nothing to tap', async (_name, answer) => {
    m.home.mockResolvedValue(answer);
    await mountList();
    expect(q('scenes-coming-soon')?.textContent).toBe('studio.comingSoon');
    expect(container.querySelector('h1')?.textContent).toBe('nav.scenes');
    expect(container.querySelector('a, button')).toBeNull();
  });

  it('an interface that is not Chinese: the placeholder, and the server is not asked', async () => {
    await mountList('en');
    expect(m.home).not.toHaveBeenCalled();
    expect(q('scenes-coming-soon')).not.toBeNull();
    expect([isScenarioLocale('zh'), isScenarioLocale('zh-CN'), isScenarioLocale('en'), isScenarioLocale('ru')]).toEqual([
      true, true, false, false,
    ]);
  });

  it('not available in this region: said in place of the list', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, availability: { asr: true, tts: false, llm: true } }));
    await mountList();
    expect(q('scenes-unavailable')?.textContent).toBe('scenes.unavailable');
    expect(qa('scene-card')).toHaveLength(0);
  });

  it('no cards: the empty line, no Start anywhere', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, cards: [] }));
    await mountList();
    expect(q('scenes-empty')?.textContent).toBe('scenes.empty');
    expect(container.querySelector('button')).toBeNull();
  });

  it('cannot be read: an inline error whose retry asks again', async () => {
    m.home.mockResolvedValue(fail(500));
    await mountList();
    expect(q('scenes-error')).not.toBeNull();
    m.home.mockResolvedValue(ok(HOME));
    await click(q('scenes-error')!.querySelector('button'));
    expect(qa('scene-card')).toHaveLength(2);
  });

  it('reads an answer the way the spec does', () => {
    expect(scenesAccessOf(ok(HOME))).toBe('shown');
    expect(scenesAccessOf(ok({ ...HOME, availability: { asr: false, tts: true, llm: true } }))).toBe('unavailable');
    expect(scenesAccessOf(fail(404))).toBe('placeholder');
    expect(scenesAccessOf(fail(403, 'scenario_refused'))).toBe('placeholder');
    expect(scenesAccessOf(fail(403, 'something_else'))).toBe('error');
    expect(scenesAccessOf(fail(500))).toBe('error');
  });
});

describe('The scene list', () => {
  it('draws exactly the cards the server sends, in its order, each opening its task card', async () => {
    await mountList();
    expect(container.querySelector('h1')?.textContent).toBe('scenes.title');
    const cards = qa('scene-card');
    expect(cards.map((c) => c.getAttribute('href'))).toEqual([
      sceneCardHref('zh', 'cafe_order_a2'),
      sceneCardHref('zh', 'team_meeting_b1'),
    ]);
    expect(cards[0].textContent).toContain('咖啡店点单');
    expect(cards[0].textContent).toContain('scenes.cardLevel.a2');
    expect(cards[0].textContent).toContain('scenes.turns:{"n":10}');
    expect(cards[1].textContent).toContain('scenes.cardLevel.b1');
    expect(q('scenes-left')?.textContent).toBe('scenes.left:{"n":3}');
    // KAZI-1538 (D52): Radio's dark look, and nothing from the app's light look or red.
    expect(q('scenes-page')?.className).toContain('from-radio-bg-top');
    expect(lightLookClasses(container)).toEqual([]);
    expect(q('scenes-records-open')?.querySelector('svg')).not.toBeNull(); // a link marked by more than colour
  });

  it('shows last time only on a card that has an entry: no "not tried yet"', async () => {
    await mountList();
    const cards = qa('scene-card');
    expect(cards[0].querySelector('[data-testid="scene-card-last"]')).toBeNull();
    const last = cards[1].querySelector('[data-testid="scene-card-last"]');
    expect(last?.textContent).toContain('scenes.result.notDone');
    expect(last?.textContent).toContain('scenes.goalsMet:{"met":2,"total":3}');
  });

  it('none left today: said plainly, and the cards still open', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, sessions_left_today: 0 }));
    await mountList();
    expect(q('scenes-left')?.textContent).toBe('scenes.noneLeft');
    expect(qa('scene-card')).toHaveLength(2);
  });

  it('a scene left open is ended once, as user_end, and never resumed', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, open_session_id: 'left1' }));
    await mountList();
    await mountCard();
    expect(m.end.mock.calls).toEqual([['left1', 'user_end']]);
  });
});

describe('The scene list: covers, tags and badges (KAZI-1539, Scenario English 0.3 · D53)', () => {
  const covered = (aigc_label?: boolean) =>
    ok({
      ...HOME,
      cards: HOME.cards.map((c, i) => ({ ...c, cover_url: i === 0 ? 'https://signed/cover.png' : null })),
      availability: { ...HOME.availability, ...(aigc_label === undefined ? {} : { aigc_label }) },
    });

  it('a cover per card: the image where cover_url is set, the scene fallback where it is null', async () => {
    m.home.mockResolvedValue(covered(true));
    await mountList();
    const covers = qa('scene-card').map((c) => c.querySelector('[data-testid="radio-cover"]') as HTMLElement);
    expect(covers.map((c) => c.getAttribute('data-kind'))).toEqual(['scene', 'scene']);
    expect(covers.map((c) => c.getAttribute('data-image'))).toEqual(['true', 'false']);
    expect(covers[1].className).toContain('from-radio-accent-start');
  });

  it('the AI badge only on an image cover, only where availability.aigc_label is true', async () => {
    m.home.mockResolvedValue(covered(true));
    await mountList();
    expect(qa('scene-card').map((c) => Boolean(c.querySelector('[data-testid="radio-cover-ai"]')))).toEqual([true, false]);
    act(() => root.unmount());
    root = createRoot(container);
    m.home.mockResolvedValue(covered(false));
    await mountList();
    expect(qa('scene-card').some((c) => c.querySelector('[data-testid="radio-cover-ai"]'))).toBe(false);
  });

  it('the English title under the Chinese one, the level as a tag, last time as a badge with its mark; no red', async () => {
    await mountList();
    const cards = qa('scene-card');
    expect(cards[0].querySelector('[data-testid="scene-card-title-en"]')?.textContent).toBe(HOME.cards[0].title_en);
    expect(cards[0].querySelector('[data-testid="scene-card-title-en"]')?.getAttribute('lang')).toBe('en');
    // #335 R1: two lines, not cut to one (the end of a B1/B2 title is what tells the levels apart); and the card's
    // hover is an outline, so the badge's surface-raised fill keeps its shape.
    expect(cards[0].querySelector('[data-testid="scene-card-title-en"]')?.className).toContain('line-clamp-2');
    // …and no display utility beside it: `block` overrides the -webkit-box line-clamp needs (#336 R2).
    expect(cards[0].querySelector('[data-testid="scene-card-title-en"]')?.className).not.toMatch(/(^|\s)(block|flex|inline-block)(\s|$)/);
    expect(cards[0].className).not.toContain('hover:bg-radio-surface-raised');
    expect(cards[0].querySelector('[data-testid="scene-card-level"]')?.className).toContain('border-radio-muted');
    const badge = cards[1].querySelector('[data-testid="scene-card-result"]') as HTMLElement;
    expect(badge.textContent).toBe('scenes.result.notDone');
    expect(badge.querySelector('svg')).not.toBeNull(); // a mark, never colour alone
    expect(badge.className).toContain('bg-radio-surface-raised');
    expect(q('scenes-left')?.className).toContain('rounded-full');
    expect(q('scenes-records-open')?.className).toContain('bg-radio-surface');
    expect(q('scenes-records-open')?.className).toContain('hover:ring-1'); // card-shaped tap target (0.5 Look)
    expect(lightLookClasses(container)).toEqual([]);
  });
});

describe('Screens and back', () => {
  it('the list is the destination; the task card and the scene screen hide the tab bar', () => {
    expect(isTopLevelScreen(scenesHref('zh'), 'zh')).toBe(true);
    expect(isTopLevelScreen(sceneCardHref('zh', 'cafe_order_a2'), 'zh')).toBe(false);
    expect(isTopLevelScreen(scenePlayHref('zh'), 'zh')).toBe(false);
    expect(resolveTopLevelDestination(sceneCardHref('zh', 'cafe_order_a2'), 'zh')).toBe('scenes');
  });
});

describe('The task card', () => {
  it('shows who is who, the goals in order with their expressions under them, and what comes after', async () => {
    await mountCard();
    expect(container.querySelector('h1')?.textContent).toBe('咖啡店点单');
    expect(q('scene-task-card')?.textContent).toContain('Ordering at a coffee shop');
    expect(q('scene-task-card')?.textContent).toContain('A customer at the counter.');
    expect(q('scene-task-card')?.textContent).toContain('the barista');
    const goals = qa('scene-goal');
    expect(goals.map((g) => g.querySelector('[data-testid="scene-goal-text"]')?.textContent)).toEqual([
      '点一杯饮品，说清大小',
      '说清堂食还是外带',
      '说怎么付款',
    ]);
    // KAZI-1540 (0.4): numbered in a circle (decorative; the <ol> numbers them for assistive technology).
    expect(goals.map((g) => g.querySelector('[data-testid="scene-goal-number"]')?.textContent)).toEqual(['1', '2', '3']);
    expect(goals[0].closest('ol')).not.toBeNull();
    expect(goals[0].querySelector('[data-testid="scene-goal-number"]')?.getAttribute('aria-hidden')).toBe('true');
    // Who is who: one card, an icon per row; the header carries the scene's cover and the level tag; the expressions
    // are chips; "after this" and the length sit together above Start.
    expect(q('scene-who')?.querySelectorAll('svg')).toHaveLength(2);
    expect(q('scene-who')?.querySelectorAll('dt > svg')).toHaveLength(2); // valid <dl>: the icon inside the <dt>
    expect(q('scene-card-header')?.querySelector('[data-testid="radio-cover"]')?.getAttribute('data-kind')).toBe('scene');
    expect(q('scene-card-header')?.querySelector('[data-testid="scene-card-level"]')?.textContent).toBe('scenes.cardLevel.a2');
    const chip = goals[0].querySelector('[data-testid="scene-expression"]')?.className ?? '';
    expect(chip).toContain('bg-radio-surface-raised'); // filled, no outline: not a button (kazispace-ui #122 R1)
    expect(chip).not.toContain('border');

    // The length above Start; "after this" in the body, in full (kazispace-ui #122 R2).
    expect(q('scene-length')?.closest('footer')?.querySelector('[data-testid="scene-start"]')).not.toBeNull();
    expect(q('scene-can-do')?.closest('footer')).toBeNull();
    expect(q('scene-can-do')?.className).not.toContain('line-clamp');
    const exprs = (g: HTMLElement) => Array.from(g.querySelectorAll('[data-testid="scene-expression"]')).map((e) => e.textContent);
    // Grouped under the goal they help, shown as written ("..." included).
    expect(exprs(goals[0])).toEqual(['Could I have ...', "I'd like a large ..."]);
    expect(exprs(goals[1])).toEqual(['For here, please.']);
    expect(q('scene-can-do')?.textContent).toContain('Can order a drink and say how to pay.');
    expect(q('scene-can-do')?.textContent).toContain('scenes.card.canDo：'); // full-width after Chinese (KAZI-1537)
    expect(q('scene-length')?.textContent).toContain('scenes.turns:{"n":10}');
    expect(q('scene-length')?.textContent).toContain('scenes.card.time');
  });

  it('back goes to the scene list', async () => {
    await mountCard();
    expect(container.querySelector('header a')?.getAttribute('href')).toBe(scenesHref('zh'));
  });

  it('none left: Start is disabled and says why, without red', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, sessions_left_today: 0 }));
    await mountCard();
    expect((q('scene-start') as HTMLButtonElement).disabled).toBe(true);
    expect(q('scene-none-left')?.textContent).toBe('scenes.noneLeft');
  });

  it.each([
    ['a card the server no longer sends', ok(HOME), 'gone_card'],
    ['switched off', fail(404), CAFE.key],
    ['not available here', ok({ ...HOME, availability: { asr: false, tts: true, llm: true } }), CAFE.key],
  ])('%s: back to the scene list', async (_name, answer, key) => {
    m.home.mockResolvedValue(answer);
    await mountCard(key);
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
    expect(q('scene-start')).toBeNull();
  });
});

describe('Starting a scene', () => {
  it('sends the card and a request id, hands the scene over and replaces the card in history', async () => {
    m.start.mockResolvedValue(ok(SESSION));
    await mountCard(MEETING.key);
    await click(q('scene-start'));
    expect(m.unlock).toHaveBeenCalled(); // inside the tap, so the opening may play at once
    const body = m.start.mock.calls[0][0];
    expect(body.card_key).toBe('team_meeting_b1');
    expect(body.request_id).toMatch(/^[A-Za-z0-9_-]{8,40}$/);
    expect(m.replace).toHaveBeenCalledWith(scenePlayHref('zh'));
    expect(m.push).not.toHaveBeenCalled();
    // The review compares with what the list showed before this scene.
    expect(takeStartedScene()).toEqual({ session: SESSION, lastResult: HOME.last_results.team_meeting_b1 });
  });

  it('a network error keeps the request id: the next Start resends the same request', async () => {
    m.start.mockResolvedValueOnce(fail(0, 'NETWORK_ERROR')).mockResolvedValueOnce(ok(SESSION));
    await mountCard();
    await click(q('scene-start'));
    await click(q('scene-start'));
    expect(m.start.mock.calls[0][0].request_id).toBe(m.start.mock.calls[1][0].request_id);
  });

  it('the first time: the disclaimer; Agree records it and then starts; Not now sends nothing', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, disclaimer_acked: false }));
    m.ack.mockResolvedValue({ success: true, status: 204 });
    m.start.mockResolvedValue(ok(SESSION));
    await mountCard();
    await click(q('scene-start'));
    expect(m.start).not.toHaveBeenCalled();
    const sheet = q('scene-disclaimer')!;
    expect(sheet.getAttribute('role')).toBe('dialog');
    expect(sheet.textContent).toContain('scenes.disclaimer.what');
    expect(sheet.textContent).toContain('scenes.disclaimer.not');
    expect(q('scene-disclaimer-help')?.textContent).toBe('scenes.disclaimer.help');
    // KAZI-1538 (D52): the card and its sheet in the dark look; Start is the one accent action.
    expect(q('scene-task-card')?.className).toContain('from-radio-bg-top');
    expect(sheet.className).toContain('bg-radio-surface');
    expect(q('scene-start')?.className).toContain('from-radio-accent-start');
    expect(lightLookClasses(document.body)).toEqual([]);
    await click(q('scene-disclaimer-later'));
    expect(q('scene-disclaimer')).toBeNull();
    expect(m.ack).not.toHaveBeenCalled();
    await click(q('scene-start'));
    await click(q('scene-disclaimer-agree'));
    expect(m.ack).toHaveBeenCalledTimes(1);
    expect(m.start).toHaveBeenCalledTimes(1);
    expect(m.replace).toHaveBeenCalledWith(scenePlayHref('zh'));
  });

  it('409 disclaimer_required shows the disclaimer again and resends the same request after Agree', async () => {
    m.start.mockResolvedValueOnce(fail(409, 'disclaimer_required')).mockResolvedValueOnce(ok(SESSION));
    m.ack.mockResolvedValue({ success: true, status: 204 });
    await mountCard();
    await click(q('scene-start'));
    expect(q('scene-disclaimer')).not.toBeNull();
    await click(q('scene-disclaimer-agree'));
    expect(m.start.mock.calls[0][0].request_id).toBe(m.start.mock.calls[1][0].request_id);
  });

  it('the disclaimer keeps focus inside, and Escape is "Not now"', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, disclaimer_acked: false }));
    await mountCard();
    await click(q('scene-start'));
    const sheet = q('scene-disclaimer')!;
    expect(sheet.contains(document.activeElement)).toBe(true);
    // Tab from the last control wraps to the first, inside the sheet.
    const buttons = Array.from(sheet.querySelectorAll('button')) as HTMLElement[];
    buttons[buttons.length - 1].focus();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    });
    expect(sheet.contains(document.activeElement)).toBe(true);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();
    expect(q('scene-disclaimer')).toBeNull();
    expect(m.ack).not.toHaveBeenCalled();
  });

  it('409 request_reused: a new request id and one more try, never a loop', async () => {
    m.start.mockResolvedValueOnce(fail(409, 'request_reused')).mockResolvedValueOnce(ok(SESSION));
    await mountCard();
    await click(q('scene-start'));
    expect(m.start).toHaveBeenCalledTimes(2);
    expect(m.start.mock.calls[0][0].request_id).not.toBe(m.start.mock.calls[1][0].request_id);
    expect(m.replace).toHaveBeenCalledWith(scenePlayHref('zh'));
    m.start.mockReset();
    m.replace.mockReset();
    m.start.mockResolvedValue(fail(409, 'request_reused'));
    await mountCard(MEETING.key);
    await click(q('scene-start'));
    expect(m.start).toHaveBeenCalledTimes(2);
    expect(m.replace).not.toHaveBeenCalled();
  });

  it('a failed acknowledgement keeps the sheet and starts nothing', async () => {
    m.home.mockResolvedValue(ok({ ...HOME, disclaimer_acked: false }));
    m.ack.mockResolvedValue(fail(500));
    await mountCard();
    await click(q('scene-start'));
    await click(q('scene-disclaimer-agree'));
    expect(q('scene-disclaimer-error')).not.toBeNull();
    expect(m.start).not.toHaveBeenCalled();
  });

  it('409 scenario_limit: back on the card with none left, Start disabled', async () => {
    m.start.mockResolvedValue(fail(409, 'scenario_limit'));
    await mountCard();
    await click(q('scene-start'));
    expect(q('scene-none-left')).not.toBeNull();
    expect((q('scene-start') as HTMLButtonElement).disabled).toBe(true);
    expect(m.replace).not.toHaveBeenCalled();
  });

  it('503: said on the card, and the button retries', async () => {
    m.start.mockResolvedValueOnce(fail(503, 'scenario_unavailable')).mockResolvedValueOnce(ok(SESSION));
    await mountCard();
    await click(q('scene-start'));
    expect(q('scene-start-unavailable')?.textContent).toBe('scenes.unavailable');
    expect(q('scene-start')?.textContent).toContain('states.retry');
    await click(q('scene-start'));
    expect(m.replace).toHaveBeenCalledWith(scenePlayHref('zh'));
  });

  it.each([
    ['403 scenario_refused', fail(403, 'scenario_refused')],
    ['404 (switched off)', fail(404)],
    ['422 scenario_card_unknown', fail(422, 'scenario_card_unknown')],
  ])('%s: back to the scene list, which reads its status again', async (_name, answer) => {
    m.start.mockResolvedValue(answer);
    await mountCard();
    const before = m.home.mock.calls.length;
    await click(q('scene-start'));
    expect(m.replace).toHaveBeenCalledWith(scenesHref('zh'));
    expect(m.home.mock.calls.length).toBeGreaterThan(before);
  });
});

describe('copy', () => {
  it('has every scenes key this slice uses, in every locale', async () => {
    const keys = ['title', 'subtitle', 'left', 'noneLeft', 'empty', 'unavailable', 'turns', 'goalsMet', 'start'];
    for (const locale of ['en', 'ru', 'kk', 'uz', 'zh']) {
      const scenes = ((await import(`@/lib/i18n/${locale}.json`)).default as Record<string, Record<string, unknown>>).scenes;
      for (const key of keys) expect(scenes[key], `${locale} scenes.${key}`).toBeTruthy();
      for (const group of ['cardLevel', 'goal', 'card', 'disclaimer', 'result']) {
        expect(Object.keys(scenes[group] as object).length, `${locale} scenes.${group}`).toBeGreaterThan(0);
      }
      const d = scenes.disclaimer as Record<string, string>;
      for (const key of ['title', 'what', 'not', 'help', 'agree', 'later']) expect(d[key], `${locale} disclaimer.${key}`).toBeTruthy();
    }
  });
});
