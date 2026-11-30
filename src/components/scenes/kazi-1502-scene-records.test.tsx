/**
 * @vitest-environment jsdom
 *
 * KAZI-1502 F-1, slice 3 — the practice records and "Clear practice records" (kazispace-ui scenario-english.md
 * 0.1, Practice records).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ records: vi.fn(), clear: vi.fn(), home: vi.fn(), review: vi.fn(), toast: vi.fn() }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, vars?: Record<string, unknown>) =>
    vars ? `${ns}.${key}:${JSON.stringify(vars)}` : `${ns}.${key}`,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/store', () => ({
  useUIStore: (select: (s: { showToast: typeof m.toast }) => unknown) => select({ showToast: m.toast }),
}));
vi.mock('@/lib/scenario/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/scenario/api')>()),
  getScenarioRecords: m.records,
  deleteScenarioRecords: m.clear,
  getScenarioHome: m.home,
  getScenarioReview: m.review,
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));

import { SceneList } from '@/components/scenes/scene-list';
import { ClearSceneRecords, SceneRecords } from '@/components/scenes/scene-records';
import { SceneReview } from '@/components/scenes/scene-review';
import { sceneRecordsHref, sceneReviewHref, scenesHref } from '@/lib/scenario/routes';
import { isTopLevelScreen } from '@/lib/top-level-nav';
import type { ScenarioRecord } from '@/types/scenario';
import { lightLookClasses } from '@/components/scenes/scenes-look.test-utils';

const rec = (over: Partial<ScenarioRecord> = {}): ScenarioRecord => ({
  session_id: 's1',
  card_key: 'team_meeting_b1',
  title_zh: '工作会议',
  title_en: 'A work meeting',
  at: '2026-11-29T10:00:00Z',
  end_reason: 'turn_limit',
  turns: 8,
  result: 'not_done',
  goals_met: 2,
  goals_total: 3,
  review_available: true,
  ...over,
});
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
/** The confirm dialog is portaled to the body. */
const dialogButton = (label: string) =>
  Array.from(document.body.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')).find((b) => b.textContent === label) as HTMLElement | undefined;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  Object.values(m).forEach((f) => f.mockReset());
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Ways in and back', () => {
  it('the scene list links to the records; the records are a sub-screen with back to the list', async () => {
    m.home.mockResolvedValue(ok({
      cards: [{ key: 'c', title_zh: '咖啡店', title_en: 'Cafe', level: 'a2', can_do: '', role_name: 'the barista', learner_role: '', goals: [], target_expressions: [], turns_max: 10 }],
      last_results: {}, sessions_left_today: 3, availability: { asr: true, tts: true, llm: true }, disclaimer_acked: true, open_session_id: null,
      limits: { record_max_ms: 1, chunk_max_ms: 1, chunks_max: 1 },
    }));
    await render(<SceneList locale="zh" />);
    expect(q('scenes-records-open')?.getAttribute('href')).toBe(sceneRecordsHref('zh'));
    expect(isTopLevelScreen(sceneRecordsHref('zh'), 'zh')).toBe(false);
    m.records.mockResolvedValue(ok({ records: [], next_before: null }));
    await render(<SceneRecords locale="zh" />);
    expect(container.querySelector('header a')?.getAttribute('href')).toBe(scenesHref('zh'));
  });
});

describe('The records', () => {
  it('newest first as sent: title, date, result and goals; a kept review opens with the card key', async () => {
    m.records.mockResolvedValue(ok({ records: [rec(), rec({ session_id: 's2', result: null, goals_met: null, goals_total: null })], next_before: null }));
    await render(<SceneRecords locale="zh" />);
    const rows = qa('scene-record');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('工作会议');
    expect(rows[0].textContent).toContain('scenes.result.notDone');
    expect(rows[0].textContent).toContain('scenes.goalsMet:{"met":2,"total":3}');
    expect(rows[0].getAttribute('href')).toBe(sceneReviewHref('zh', 's1', 'team_meeting_b1'));
    // KAZI-1542 (0.6): the result badge, as on the scene list; a card-shaped tap target (chevron, hover ring).
    expect(rows[0].querySelector('[data-testid="scene-record-result"]')?.getAttribute('data-result')).toBe('not_done');
    expect(rows[0].querySelector('[data-testid="scene-record-chevron"]')).not.toBeNull();
    expect(rows[0].className).toContain('hover:ring-radio-muted');
    expect(rows[1].querySelector('[data-testid="scene-record-last"]')).toBeNull();
    // A scene whose result is not shown: no label, no count, and nothing said about it.
    expect(rows[1].textContent).not.toContain('scenes.result');
    expect(rows[1].textContent).not.toContain('scenes.goalsMet');
    // KAZI-1538 (D52): the records in the dark look; Clear is not red.
    expect(q('scene-records')?.className).toContain('from-radio-bg-top');
    expect(lightLookClasses(container)).toEqual([]);
  });

  it('a review no longer kept: the row stays, is not a tap target, and names no number of days', async () => {
    m.records.mockResolvedValue(ok({ records: [rec({ review_available: false })], next_before: null }));
    await render(<SceneRecords locale="zh" />);
    const row = q('scene-record')!;
    expect(row.tagName).toBe('DIV');
    expect(row.getAttribute('data-review')).toBe('gone');
    expect(row.textContent).toContain('scenes.records.expired');
    // KAZI-1542 (0.6): no chevron, no hover ring.
    expect(row.querySelector('[data-testid="scene-record-chevron"]')).toBeNull();
    expect(row.className).not.toContain('hover:');
  });

  it('a scene that is no longer offered: said in place of the title, and its review has no "again"', async () => {
    m.records.mockResolvedValue(ok({ records: [rec({ title_zh: null, title_en: null })], next_before: null }));
    await render(<SceneRecords locale="zh" />);
    expect(q('scene-record')?.textContent).toContain('scenes.records.removed');
    expect(q('scene-record')?.getAttribute('href')).toBe(sceneReviewHref('zh', 's1'));
  });

  it('older records that fail to load: said, and the button stays for another try (#331 review R1)', async () => {
    m.records.mockResolvedValueOnce(ok({ records: [rec()], next_before: 'cursor1' })).mockResolvedValueOnce(fail(500));
    await render(<SceneRecords locale="zh" />);
    await click(q('scene-records-more'));
    expect(m.toast).toHaveBeenCalledWith('scenes.unavailable', 'error');
    expect(qa('scene-record')).toHaveLength(1);
    expect(q('scene-records-more')).not.toBeNull();
  });

  it('older records: asked with next_before and added below', async () => {
    m.records
      .mockResolvedValueOnce(ok({ records: [rec()], next_before: 'cursor1' }))
      .mockResolvedValueOnce(ok({ records: [rec({ session_id: 's0' })], next_before: null }));
    await render(<SceneRecords locale="zh" />);
    expect(q('scene-records-more')?.textContent).toBe('scenes.records.more');
    await click(q('scene-records-more'));
    expect(m.records.mock.calls).toEqual([[null], ['cursor1']]);
    expect(qa('scene-record')).toHaveLength(2);
    expect(q('scene-records-more')).toBeNull();
  });

  it('empty, and cannot be read with a retry', async () => {
    m.records.mockResolvedValueOnce(fail(500)).mockResolvedValue(ok({ records: [], next_before: null }));
    await render(<SceneRecords locale="zh" />);
    await click(q('scene-records-error')!.querySelector('button'));
    expect(q('scene-records-empty')?.textContent).toBe('scenes.records.empty');
    // Nothing to clear: no Clear on an empty list.
    expect(q('scene-records-clear')).toBeNull();
  });
});

describe('The review opened from the records', () => {
  it('offers "Practise this scene again" with the card key the row carried', async () => {
    m.review.mockResolvedValue(ok({ status: 'ready', result: 'passed', goals: [], fixes: [], expressions: [], lines: [] }));
    await render(<SceneReview locale="zh" sessionId="s-from-records" cardKey="team_meeting_b1" />);
    expect(q('scene-review-again')?.getAttribute('href')).toBe('/zh/scenes/card/team_meeting_b1');
    // No comparison: that needs the result from before the scene, which only the scene itself hands over.
    expect(q('scene-review-last-time')).toBeNull();
  });
});

describe('Clearing', () => {
  it('asks first; Yes deletes and empties the list', async () => {
    m.records.mockResolvedValue(ok({ records: [rec()], next_before: null }));
    m.clear.mockResolvedValue({ success: true, status: 204 });
    await render(<SceneRecords locale="zh" />);
    await click(q('scene-records-clear'));
    expect(m.clear).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('scenes.records.clearTitle');
    expect(document.body.textContent).toContain('scenes.records.clearBody');
    // KAZI-1538 (D52): the confirmation on the dark surface, no red; its buttons keep the light text on hover and a
    // dark ring offset (#334 R1: the ghost variant's near-black hover text and white ring offset are replaced).
    for (const b of Array.from(document.body.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button'))) {
      if (b.textContent) expect(b.className).toContain('hover:text-radio-text');
    }
    expect(document.body.querySelector('[role="dialog"] .bg-radio-surface, [role="alertdialog"] .bg-radio-surface, .bg-radio-surface[role="dialog"]')).not.toBeNull();
    expect(lightLookClasses(document.body)).toEqual([]);
    await click(dialogButton('scenes.records.clearYes') ?? null);
    expect(m.clear).toHaveBeenCalledTimes(1);
    expect(q('scene-records-empty')).not.toBeNull();
  });

  it('Cancel sends nothing', async () => {
    m.records.mockResolvedValue(ok({ records: [rec()], next_before: null }));
    await render(<SceneRecords locale="zh" />);
    await click(q('scene-records-clear'));
    await click(dialogButton('scenes.records.clearNo') ?? null);
    expect(m.clear).not.toHaveBeenCalled();
    expect(qa('scene-record')).toHaveLength(1);
  });

  it('a failed clear says so and keeps the list', async () => {
    m.records.mockResolvedValue(ok({ records: [rec()], next_before: null }));
    m.clear.mockResolvedValue(fail(500));
    await render(<SceneRecords locale="zh" />);
    await click(q('scene-records-clear'));
    await click(dialogButton('scenes.records.clearYes') ?? null);
    expect(m.toast).toHaveBeenCalledWith('scenes.unavailable', 'error');
    expect(qa('scene-record')).toHaveLength(1);
  });

  it('under Me: a row for any signed-in user, which asks nothing of the server until confirmed', async () => {
    m.clear.mockResolvedValue({ success: true, status: 204 });
    // Me has no query client around it: the row must not need one.
    await act(async () => root.render(<ClearSceneRecords variant="row" />));
    await settle();
    expect(q('me-clear-scene-records')?.textContent).toBe('scenes.records.clear');
    expect(m.home).not.toHaveBeenCalled();
    expect(m.records).not.toHaveBeenCalled();
    await click(q('me-clear-scene-records'));
    await click(dialogButton('scenes.records.clearYes') ?? null);
    expect(m.clear).toHaveBeenCalledTimes(1);
    // Nothing on Me changes, so the result is said (#331 review R1).
    expect(m.toast).toHaveBeenCalledWith('scenes.records.empty', 'info');
  });
});
