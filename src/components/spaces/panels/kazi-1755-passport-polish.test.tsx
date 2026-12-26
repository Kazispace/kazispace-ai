/**
 * @vitest-environment jsdom
 *
 * KAZI-1755 — kazispace-ui Exam 0.23, Passport mode: the empty line only when Ability has no overall score either
 * (caption size); two semibold heading levels ("Type"); weakest points as name + large percentage + coloured bar
 * ("Weakest points"), with one accessible name per point. Rendered for real with the zh messages.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '@/lib/i18n/en.json';
import zh from '@/lib/i18n/zh.json';
import { mergeMessages } from '@/lib/i18n/merge-messages';
import type { EnglishAbilityState } from '@/hooks/use-english-ability';
import type { EnglishAbility, EnglishAbilityWeakTag } from '@/types/english-ability';
import { masteryTone } from '@/lib/english-tutor/passport-view';

import fixture from '@/lib/english-tutor/__fixtures__/kazi1067_ability_response.json';

let nextState: EnglishAbilityState = { kind: 'loading' };
vi.mock('@/hooks/use-english-ability', () => ({
  useEnglishAbility: () => ({ state: nextState, refetch: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const profile = vi.hoisted(() => ({ value: null as null | { display_level: number }, status: 'empty' }));
vi.mock('@/hooks/use-english-profile', () => ({
  useEnglishProfile: () => ({ profile: profile.value, profileStatus: profile.status }),
}));
vi.mock('@/components/english/epp-passport-home', () => ({
  EppPassportHome: () => <div data-testid="passport-card" />,
}));
vi.mock('@/lib/constants', async (orig) => ({
  ...(await orig<typeof import('@/lib/constants')>()),
  EPP_PROFILE_ENABLED: true,
}));
vi.mock('@/hooks/use-workspace-assets', () => ({
  useWorkspaceAssets: () => ({
    items: [{ asset_id: 'a1', display_name: 'IELTS report', is_current: true }],
    isLoading: false,
    error: null,
    refresh: vi.fn(),
  }),
}));

import { EnglishAbilitySection } from '@/components/spaces/panels/english-ability-section';
import { ExamPassportPanel } from '@/components/exam/exam-passport-panel';

const messages = mergeMessages(en, zh) as AbstractIntlMessages;
let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  profile.value = null;
  profile.status = 'empty';
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const tag = (id: string, p: number, n = 4, zhName = id): EnglishAbilityWeakTag => ({
  tag: id,
  skill_area: 'grammar',
  p_mastery: p,
  obs_count: n,
  label: { zh: zhName, en: id },
  action: { type: 'et_next_practice', label: '练这个', payload: {} } as EnglishAbilityWeakTag['action'],
});

function ability(extra: Partial<EnglishAbility> = {}): EnglishAbility {
  return { ...(fixture.populated as unknown as EnglishAbility), ...extra };
}

function renderNode(node: React.ReactNode) {
  act(() => {
    root.render(
      <NextIntlClientProvider locale="zh" messages={messages} timeZone="UTC">
        {node}
      </NextIntlClientProvider>
    );
  });
}
const renderSection = (a: EnglishAbility, variant: 'panel' | 'passport' = 'passport') => {
  nextState = { kind: 'ready', ability: a };
  renderNode(<EnglishAbilitySection variant={variant} />);
};
const renderPanel = (state: EnglishAbilityState, authenticated = true) => {
  nextState = state;
  renderNode(<ExamPassportPanel authenticated={authenticated} onPractise={vi.fn()} onSprint={vi.fn()} />);
};
const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const qa = (id: string) => Array.from(container.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];

describe('Weakest points (Exam 0.23)', () => {
  it('thresholds: below 40 score-low, 40–69 warning, 70 and above score-good — percentage and fill alike', () => {
    expect([0, 39, 40, 69, 70, 100].map(masteryTone)).toEqual(['low', 'low', 'mid', 'mid', 'good', 'good']);
    // Server order kept (it is not sorted here, even though this list is not lowest-first).
    renderSection(ability({ weak_tags: [tag('a', 0.39), tag('b', 0.4), tag('c', 0.69), tag('d', 0.7)] }));
    const points = qa('weak-point');
    expect(points.map((p) => p.querySelector('[data-testid="weak-point-percent"]')!.textContent)).toEqual([
      '39%',
      '40%',
      '69%',
      '70%',
    ]);
    const expected = [
      ['text-exam-score-low', 'bg-exam-score-low'],
      ['text-feedback-warning', 'bg-feedback-warning'],
      ['text-feedback-warning', 'bg-feedback-warning'],
      ['text-exam-score-good', 'bg-exam-score-good'],
    ];
    points.forEach((p, i) => {
      const percent = p.querySelector('[data-testid="weak-point-percent"]')!;
      const fill = p.querySelector('[data-testid="weak-point-fill"]') as HTMLElement;
      expect(percent.className).toContain(expected[i][0]);
      expect(percent.className).toContain('text-base'); // text.style.heading
      expect(percent.className).toContain('font-semibold');
      expect(percent.className).toContain('tabular-nums');
      expect(fill.className).toContain(expected[i][1]);
    });
    expect((points[0].querySelector('[data-testid="weak-point-fill"]') as HTMLElement).style.width).toBe('39%');
  });

  it('a 6px rounded bar on the border-default track, at least 6px filled at 0%, hidden from assistive technology', () => {
    renderSection(ability({ weak_tags: [tag('zero', 0)] }));
    const bar = q('weak-point-bar')!;
    expect(bar.className).toContain('h-1.5'); // 6px
    expect(bar.className).toContain('rounded-full');
    expect(bar.className).toContain('bg-workspace-border'); // color.border.default
    expect(bar.className).toContain('w-full');
    const fill = q('weak-point-fill')!;
    expect(fill.style.width).toBe('0%');
    expect(fill.className).toContain('min-w-[6px]');
    expect(bar.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelector('[role="meter"]')).toBeNull();
  });

  it('accessible name: name, mastery and evidence ("拼写错误：掌握度 17% · 3 次练习")', () => {
    renderSection(ability({ weak_tags: [tag('g.spelling', 0.17, 3, '拼写错误')] }));
    expect(q('weak-point-name')!.textContent).toBe('拼写错误：掌握度 17% · 3 次练习');
    expect(q('weak-point-name')!.className).toContain('sr-only');
    // The visible name and caption are hidden, so the point is read once.
    const visible = q('weak-point')!.querySelector('[aria-hidden="true"]')!;
    expect(visible.textContent).toContain('拼写错误');
    expect(visible.textContent).toContain('3 次练习');
  });

  it("the English space's panel keeps its own weak-point look", () => {
    renderSection(ability({ weak_tags: [tag('a', 0.39)] }), 'panel');
    expect(q('weak-point')).toBeNull();
    expect(container.querySelector('[role="meter"]')).not.toBeNull();
  });
});

describe('Type (Exam 0.23)', () => {
  it('section headings are text.style.heading; row names and their scores label-lg semibold', () => {
    renderSection(
      ability({
        weak_tags: [tag('a', 0.5)],
        passport_overall: 3.5,
        objective: { grammar: { score: 3.2, confidence: 'high', evidence_n: 40, evidence_weight: 35 }, vocabulary: null },
        passport_trend: { days: 15, zone: 'UTC', points: [] },
      })
    );
    for (const id of ['english-ability-heading', 'english-weak-heading']) {
      const h = container.querySelector(`#${id}`)!;
      expect(h.className, id).toContain('text-base');
      expect(h.className, id).toContain('font-semibold');
    }
    const label = q('ability-overall-label')!;
    expect(label.className).toContain('text-sm');
    expect(label.className).toContain('font-semibold');
    for (const id of ['writing', 'speaking', 'grammar', 'vocabulary']) {
      const name = q(`ability-row-${id}`)!.querySelector('h3')!;
      expect(name.className, id).toContain('text-sm');
      expect(name.className, id).toContain('font-semibold');
    }
    for (const id of ['writing', 'speaking', 'grammar']) {
      const score = q(`ability-score-${id}`)!;
      expect(score.className, id).toContain('text-sm');
      expect(score.className, id).toContain('font-semibold');
      expect(score.className, id).not.toContain('text-lg');
    }
    // The overall score keeps its larger size.
    expect(q('ability-overall')!.className).toContain('text-2xl');
  });

  it("the English space's panel keeps its sizes", () => {
    renderSection(ability(), 'panel');
    expect(container.querySelector('#english-ability-heading')!.className).not.toContain('text-base');
    expect(q('ability-score-writing')!.className).toContain('text-lg');
  });

  it("the English reports' heading is a section heading", () => {
    renderPanel({ kind: 'ready', ability: ability() });
    const h = q('exam-passport-reports-heading')!;
    expect(h.className).toContain('text-base');
    expect(h.className).toContain('font-semibold');
  });
});

describe('The empty line (Exam 0.23)', () => {
  it('hidden when there is no level but Ability has an overall score', () => {
    renderPanel({ kind: 'ready', ability: ability() });
    expect(q('exam-passport-empty')).toBeNull();
  });

  it('hidden when the passport overall is the score (0.19 display)', () => {
    renderPanel({
      kind: 'ready',
      ability: ability({ overall: null, passport_overall: 2.5, passport_trend: { days: 15, zone: 'UTC', points: [] } }),
    });
    expect(q('exam-passport-empty')).toBeNull();
  });

  it('shown, in caption size and secondary colour, when neither has a score', () => {
    renderPanel({ kind: 'ready', ability: ability({ overall: null, modalities: {} }) });
    const p = q('exam-passport-empty')!;
    expect(p.textContent).toBe('这里还空着。练一组，进步就从这儿开始记。');
    expect(p.className).toContain('text-xs');
    expect(p.className).toContain('text-workspace-secondary');
  });

  it('shown when the ability is switched off or failed, and signed out; not while it loads', () => {
    renderPanel({ kind: 'unavailable' });
    expect(q('exam-passport-empty')).not.toBeNull();
    renderPanel({ kind: 'error', message: 'x' });
    expect(q('exam-passport-empty')).not.toBeNull();
    renderPanel({ kind: 'loading' }, false);
    expect(q('exam-passport-empty')).not.toBeNull();
    renderPanel({ kind: 'loading' });
    expect(q('exam-passport-empty')).toBeNull();
  });

  it('hidden once grammar or vocabulary has progress, shown while every count is 0 (Exam 0.27)', () => {
    const progress = (done: number) =>
      ability({
        overall: null,
        modalities: {},
        objective_progress: { grammar: { done, needed: 10 }, vocabulary: { done: 0, needed: 10 } },
      });
    renderPanel({ kind: 'ready', ability: progress(5) });
    expect(q('exam-passport-empty')).toBeNull();
    renderPanel({ kind: 'ready', ability: progress(0) });
    expect(q('exam-passport-empty')).not.toBeNull();
  });

  it('not shown with a passport level', () => {
    profile.value = { display_level: 3 };
    profile.status = 'ready';
    renderPanel({ kind: 'ready', ability: ability({ overall: null, modalities: {} }) });
    expect(q('exam-passport-empty')).toBeNull();
  });
});
