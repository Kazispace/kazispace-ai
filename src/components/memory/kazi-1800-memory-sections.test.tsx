/**
 * @vitest-environment jsdom
 *
 * KAZI-1800 (kazispace-ui `docs/patterns/my-memory.md` 0.3, D83): My memory's two read-only sections, Your English
 * and What you've practised, and that they do not depend on the memory service.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  ability: { state: { kind: 'loading' } as Record<string, unknown>, refetch: vi.fn() },
  stats: vi.fn(),
  records: vi.fn(),
  writeExamMode: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useTranslations:
    (ns: string) =>
    (key: string, values?: Record<string, unknown>) =>
      values ? `${ns}.${key}${JSON.stringify(values)}` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/zh/memory' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/hooks/use-english-ability', () => ({ useEnglishAbility: () => m.ability }));
vi.mock('@/lib/fun-listening/api', () => ({ getFunListeningStats: m.stats }));
vi.mock('@/lib/scenario/api', () => ({ getLatestScenarioRecord: m.records }));
vi.mock('@/lib/exam-mode', async (orig) => ({ ...(await orig<typeof import('@/lib/exam-mode')>()), writeExamMode: m.writeExamMode }));
vi.mock('@/lib/memory/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/memory/api')>()),
  getMemorySettings: () => Promise.resolve({ success: false, status: 404, errorCode: 'REGION_ACCOUNT_NOT_FOUND' }),
  listMemory: () => Promise.resolve({ success: false, status: 404, errorCode: 'REGION_ACCOUNT_NOT_FOUND' }),
}));

import { MyMemory } from '@/components/memory/my-memory';
import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';

const ok = <T,>(data: T) => ({ success: true, data, status: 200 });
const STATS = { listen_minutes: 42, streak_days: 1, finished: 7, questions_total: 0, blanks_total: 0, vocab_count: 3 };
const RECORD = { session_id: 's1', card_key: 'c1', title_zh: '面试', title_en: 'Job interview', at: '2026-12-20T08:00:00Z', end_reason: 'user_end', turns: 5, review_available: true };
const ABILITY = {
  scale: '0-6',
  scale_version: 'v1',
  overall: 3,
  modalities: { writing: { current: 3.1 }, speaking: null },
  resolved_tags: [],
  updated_at: null,
  passport_overall: 3.04,
  passport_levels: { overall: 'B1', writing: 'B1', speaking: null, grammar: null, vocabulary: null },
  objective_progress: { grammar: { done: 4, needed: 10 }, vocabulary: { done: 2, needed: 10 } },
  // A current server: with `passport_trend` the passport shows `passport_overall` (an older one falls back to `overall`).
  passport_trend: { points: [], change: null },
};

let container: HTMLDivElement;
let root: Root;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const render = async (node: React.ReactNode) => {
  act(() => root.render(node));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  m.ability.state = { kind: 'ready', ability: ABILITY };
  m.stats.mockReset().mockResolvedValue(ok(STATS));
  m.records.mockReset().mockResolvedValue(ok({ records: [RECORD], next_before: null }));
  m.writeExamMode.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Your English', () => {
  it("shows the passport's levels, a dash for a skill with none, the note and a link to Passport mode", async () => {
    await render(<MyMemory locale="zh" />);
    expect(q('my-memory-level-overall')!.textContent).toContain('"level":"B1"');
    expect(q('my-memory-english-overall')!.textContent).toContain('3.04');
    expect(q('my-memory-level-writing')!.textContent).toContain('"level":"B1"');
    expect(q('my-memory-level-speaking')!.textContent).toBe('—');
    expect(q('my-memory-level-note')!.textContent).toBe('english.ability.levelNote');
    act(() => void q('my-memory-english-details')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(m.writeExamMode).toHaveBeenCalledWith('passport');
  });

  it('says so when nothing is measured yet', async () => {
    m.ability.state = { kind: 'ready', ability: { ...ABILITY, passport_overall: null, overall: null, passport_levels: null, modalities: {} } };
    await render(<MyMemory locale="zh" />);
    expect(q('my-memory-english-empty')).not.toBeNull();
    expect(q('my-memory-level-note')).toBeNull();
  });

  it('is not shown at all when the ability passport is off on the server', async () => {
    m.ability.state = { kind: 'unavailable' };
    await render(<MyMemory locale="zh" />);
    expect(q('my-memory-english')).toBeNull();
    expect(q('my-memory-footprint')).not.toBeNull();
  });
});

describe("What you've practised", () => {
  it('has one row per feature with something to show, each opening its history', async () => {
    await render(<MyMemory locale="zh" />);
    const listening = q('my-memory-footprint-listening')!;
    expect(listening.getAttribute('href')).toBe('/zh/listening/history');
    expect(listening.textContent).toContain('"minutes":42');
    const scenes = q('my-memory-footprint-scenes')!;
    expect(scenes.getAttribute('href')).toBe('/zh/scenes/records');
    expect(scenes.textContent).toContain('"title":"面试"');
    const exam = q('my-memory-footprint-exam')!;
    // #262 review: no count — `done` is level progress, not questions.
    expect(exam.textContent).toContain('mine.memory.footprint.exam');
    expect(exam.textContent).not.toMatch(/\d/);
    act(() => void exam.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(m.writeExamMode).toHaveBeenCalledWith('form');
    expect(q('my-memory-footprint-partial')).toBeNull();
  });

  it('hides a feature that is not offered (403 / 404) or empty, and says "nothing yet" when none is left', async () => {
    m.stats.mockResolvedValue({ success: false, status: 403, errorCode: 'fl_paid_required' });
    m.records.mockResolvedValue(ok({ records: [], next_before: null }));
    m.ability.state = { kind: 'ready', ability: { ...ABILITY, objective_progress: null } };
    await render(<MyMemory locale="zh" />);
    expect(q('my-memory-footprint-listening')).toBeNull();
    expect(q('my-memory-footprint-scenes')).toBeNull();
    expect(q('my-memory-footprint-exam')).toBeNull();
    expect(q('my-memory-footprint-empty')).not.toBeNull();
    expect(q('my-memory-footprint-partial')).toBeNull();
  });

  it('a failed read hides its row and adds the partial line; the other rows stay', async () => {
    m.stats.mockResolvedValue({ success: false, status: 500 });
    await render(<MyMemory locale="zh" />);
    expect(q('my-memory-footprint-listening')).toBeNull();
    expect(q('my-memory-footprint-scenes')).not.toBeNull();
    expect(q('my-memory-footprint-partial')).not.toBeNull();
  });

  it('does not ask for scenario records outside Chinese', async () => {
    await render(<MyMemory locale="en" />);
    expect(m.records).not.toHaveBeenCalled();
    expect(q('my-memory-footprint-scenes')).toBeNull();
    expect(q('my-memory-footprint-listening')).not.toBeNull();
  });
});

describe('independence from the memory service', () => {
  it('with memory unavailable (plain 404), only About you says so; the other two sections show', async () => {
    await render(<MyMemory locale="zh" />);
    expect(q('my-memory-unavailable')).not.toBeNull();
    expect(q('my-memory-english')).not.toBeNull();
    expect(q('my-memory-footprint-listening')).not.toBeNull();
  });

  it('has the new copy in English and Chinese', () => {
    for (const d of [en, zh]) {
      const mem = (d as unknown as { mine: { memory: Record<string, Record<string, string>> } }).mine.memory;
      for (const k of ['title', 'details', 'empty']) expect(mem.english[k]).toBeTruthy();
      for (const k of ['title', 'listening', 'scenes', 'exam', 'partial', 'empty']) expect(mem.footprint[k]).toBeTruthy();
      for (const k of ['title', 'unavailable']) expect(mem.about[k]).toBeTruthy();
    }
  });
});
