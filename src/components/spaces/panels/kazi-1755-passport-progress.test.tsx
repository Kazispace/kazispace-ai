/**
 * @vitest-environment jsdom
 *
 * KAZI-1755 — the ability in Exam's Passport mode, kazispace-ui Exam 0.21 ("Passport mode" → "Ability"):
 * the 0.19 parts (passport overall + 15-day chart, grammar and vocabulary rows) and the 0.21 parts (the server's
 * change and a sparkline per row), with the fallbacks "When the new data is missing" (0.18 and 0.19 shapes).
 * Rendered for real with the English messages.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '@/lib/i18n/en.json';
import type { EnglishAbilityState } from '@/hooks/use-english-ability';
import type {
  EnglishAbility,
  EnglishPassportChange,
  EnglishPassportTrend,
  EnglishPassportTrendPoint,
} from '@/types/english-ability';
import { levelOfScore, objectiveCount, passportDisplay, passportLevel } from '@/lib/english-tutor/passport-view';

import fixture from '@/lib/english-tutor/__fixtures__/kazi1067_ability_response.json';

let nextState: EnglishAbilityState = { kind: 'loading' };
vi.mock('@/hooks/use-english-ability', () => ({
  useEnglishAbility: () => ({ state: nextState, refetch: vi.fn() }),
}));

import { EnglishAbilitySection } from '@/components/spaces/panels/english-ability-section';

const messages = en as unknown as AbstractIntlMessages;
let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const base = (): EnglishAbility => fixture.populated as unknown as EnglishAbility;

const DATES = Array.from({ length: 15 }, (_, i) => `2026-12-${String(i + 9).padStart(2, '0')}`);

/** 15 points; `overall[i]` and `skills[skill][i]` per day; `skills: false` = a 0.19 server (no `skills`). */
function points(
  overall: Array<number | null>,
  skills: Record<string, Array<number | null>> | false = {}
): EnglishPassportTrendPoint[] {
  return DATES.map((date, i) => {
    const p: EnglishPassportTrendPoint = { date, overall: overall[i] ?? null };
    if (skills !== false) {
      p.skills = {
        writing: skills.writing?.[i] ?? null,
        speaking: skills.speaking?.[i] ?? null,
        grammar: skills.grammar?.[i] ?? null,
        vocabulary: skills.vocabulary?.[i] ?? null,
      };
    }
    return p;
  });
}

const ramp = (from: number, step: number) => DATES.map((_, i) => Math.round((from + i * step) * 100) / 100);

const chg = (delta: number, from_date = '2026-12-09'): EnglishPassportChange => ({
  from_date,
  from: 3,
  to: 3 + delta,
  delta,
});

function ability(extra: Partial<EnglishAbility>): EnglishAbility {
  return { ...base(), ...extra };
}

const objective = {
  grammar: { score: 3.5, confidence: 'high' as const, evidence_n: 120, evidence_weight: 41.7 },
  vocabulary: { score: 2.75, confidence: 'high' as const, evidence_n: 77, evidence_weight: 33.0 },
};

function full(change: EnglishPassportTrend['change']): EnglishAbility {
  return ability({
    passport_overall: 3.71,
    objective,
    passport_trend: {
      days: 15,
      zone: 'Asia/Almaty',
      points: points(ramp(3, 0.05), {
        writing: ramp(3.5, 0.03),
        speaking: [null, null, null, null, null, null, null, null, null, null, null, null, null, null, 4],
        grammar: ramp(3, 0.04),
        vocabulary: ramp(2, 0.05),
      }),
      change,
    },
  });
}

function render(a: EnglishAbility, variant: 'panel' | 'passport' = 'passport') {
  nextState = { kind: 'ready', ability: a };
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <EnglishAbilitySection variant={variant} />
      </NextIntlClientProvider>
    );
  });
  return container.textContent ?? '';
}

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);

describe('When the new data is missing (Exam 0.19 / 0.21)', () => {
  it.each([
    ['null', null],
    ['missing', undefined],
  ])('passport_trend %s ⇒ exactly the 0.18 display: overall, no chart, no grammar or vocabulary', (_, trend) => {
    const a = ability({ passport_overall: null, objective: null, passport_trend: trend as null });
    if (trend === undefined) {
      delete (a as Partial<EnglishAbility>).passport_trend;
      delete (a as Partial<EnglishAbility>).passport_overall;
      delete (a as Partial<EnglishAbility>).objective;
    }
    expect(passportDisplay(a)).toBe('0.18');
    const pristine = render(base()); // a pre-0.19 response, with none of the new fields
    const pristineHtml = container.innerHTML;
    const text = render(a);
    expect(text).toBe(pristine);
    expect(container.innerHTML).toBe(pristineHtml);
    expect(q('ability-overall')?.textContent).toContain('3.94'); // `overall`
    expect(q('ability-trend')).toBeNull();
    expect(q('ability-trend-empty')).toBeNull();
    expect(q('ability-row-grammar')).toBeNull();
    expect(q('ability-row-vocabulary')).toBeNull();
    expect(text).not.toContain('questions practised');
    expect(container.querySelector('[data-testid^="ability-change-"]')).toBeNull();
    expect(container.querySelector('[data-testid^="ability-sparkline-"]')).toBeNull();
  });

  it('even a stray passport_overall / objective is ignored when passport_trend is null', () => {
    render(ability({ passport_overall: 5.5, objective, passport_trend: null }));
    expect(q('ability-overall')?.textContent).toContain('3.94');
    expect(q('ability-row-grammar')).toBeNull();
  });

  it('passport_trend without change ⇒ the 0.19 display: chart and grammar / vocabulary, no change, no sparklines', () => {
    const a = full(undefined);
    expect(passportDisplay(a)).toBe('0.19');
    render(a);
    expect(q('ability-overall')?.textContent).toContain('3.71'); // passport_overall, not overall
    expect(q('ability-trend')).not.toBeNull();
    expect(q('ability-row-grammar')).not.toBeNull();
    expect(q('ability-row-vocabulary')).not.toBeNull();
    expect(container.querySelector('[data-testid^="ability-change-"]')).toBeNull();
    expect(container.querySelector('[data-testid^="ability-sparkline-"]')).toBeNull();
  });

  it('points without skills ⇒ the 0.19 display even when change is present', () => {
    const a = ability({
      passport_overall: 3.71,
      objective,
      passport_trend: { days: 15, zone: 'UTC', points: points(ramp(3, 0.05), false), change: { overall: chg(0.5) } },
    });
    expect(passportDisplay(a)).toBe('0.19');
    render(a);
    expect(q('ability-trend')).not.toBeNull();
    expect(q('ability-row-grammar')).not.toBeNull();
    expect(container.querySelector('[data-testid^="ability-change-"]')).toBeNull();
    expect(container.querySelector('[data-testid^="ability-sparkline-"]')).toBeNull();
  });

  it("the English space's panel reads none of the new fields", () => {
    render(full({ overall: chg(0.4) }), 'panel');
    expect(q('ability-overall')?.textContent).toContain('3.94');
    expect(q('ability-trend')).toBeNull();
    expect(q('ability-row-grammar')).toBeNull();
    expect(container.querySelector('[data-testid^="ability-change-"]')).toBeNull();
    expect(container.querySelector('[data-testid^="ability-sparkline-"]')).toBeNull();
  });
});

describe('Level (Exam 0.24)', () => {
  it('each level starts at its lower bound, on the score as shown; nothing without a score', () => {
    const at = [0, 1.49, 1.5, 2.49, 2.5, 3.49, 3.5, 4.49, 4.5, 5.49, 5.5, 6].map((s) => levelOfScore(s));
    expect(at).toEqual(['A1', 'A1', 'A2', 'A2', 'B1', 'B1', 'B2', 'B2', 'C1', 'C1', 'C2', 'C2']);
    expect(levelOfScore(2.496)).toBe('B1'); // shown as 2.50
    expect(levelOfScore(null)).toBeNull();
    expect(levelOfScore(undefined)).toBeNull();
  });

  it('the passport shows it beside the overall and each scored skill; the English space panel does not', () => {
    render(full(undefined));
    expect(q('ability-level-overall')?.textContent).toBe('B2'); // 3.71
    expect(q('ability-level-grammar')).not.toBeNull();
    expect(q('ability-level-note')?.textContent).toBe('Levels are estimates from your practice, not exam results.');
    render(full(undefined), 'panel');
    expect(container.querySelector('[data-testid^="ability-level-"]')).toBeNull();
  });

  it("shows the server's level when it is sent, and the score's own when it is not (KAZI-1778)", () => {
    const sent = { passport_levels: { overall: 'B1', writing: null } };
    expect(passportLevel(sent, 'overall', 2.49)).toBe('B1'); // held by the server's margin
    expect(passportLevel(sent, 'writing', 2.49)).toBe('A2');
    expect(passportLevel({ passport_levels: { overall: 'Z9' } }, 'overall', 2.49)).toBe('A2');
    expect(passportLevel({}, 'overall', 2.49)).toBe('A2');
    expect(passportLevel(sent, 'overall', null)).toBeNull();
    render({ ...full(undefined), passport_levels: { overall: 'C1', grammar: 'A1' } });
    expect(q('ability-level-overall')?.textContent).toBe('C1');
    expect(q('ability-level-grammar')?.textContent).toBe('A1');
  });
});

describe('Overall chart (Exam 0.19)', () => {
  it('15 days, y 0–6, captioned; a null day is a gap, never drawn as 0', () => {
    const overall: Array<number | null> = ramp(3, 0.1);
    overall[4] = null;
    overall[5] = null;
    overall[10] = null;
    render(ability({ passport_overall: 4.4, objective: null, passport_trend: { days: 15, zone: 'UTC', points: points(overall, false) } }));
    const chart = q('ability-trend');
    expect(chart?.textContent).toContain('Overall · last 15 days');
    // Since 0.22 the drawn chart is the Day-by-day trigger: the button carries the name, the drawing is hidden.
    expect(chart?.querySelector('button')?.getAttribute('aria-label')).toBe('Overall: see each day');
    expect(chart?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    const segs = chart!.querySelectorAll('[data-testid="ability-trend-series"] [data-testid="series-segment"]');
    expect(segs).toHaveLength(3); // [0..3] [6..9] [11..14] — two gaps
    const ys = Array.from(chart!.querySelectorAll('polyline')).flatMap((pl) =>
      (pl.getAttribute('points') ?? '').split(' ').map((xy) => Number(xy.split(',')[1]))
    );
    expect(ys).toHaveLength(12); // 15 days − 3 nulls: no point at 0 for the gaps
    expect(chart!.querySelector('[data-testid="series-today"]')).not.toBeNull();
    // Axis 0–6.
    const ticks = Array.from(chart!.querySelectorAll('text')).map((t) => t.textContent);
    expect(ticks).toEqual(expect.arrayContaining(['0', '6']));
  });

  it('every point null ⇒ trendEmpty in place of the chart', () => {
    render(ability({ passport_overall: null, objective: null, passport_trend: { days: 15, zone: 'UTC', points: points([], false) } }));
    expect(q('ability-trend')).toBeNull();
    expect(q('ability-trend-empty')?.textContent).toBe(
      'Your overall score will show here, day by day, once you have one.'
    );
  });
});

describe('Grammar and vocabulary (Exam 0.19)', () => {
  it('high: score and floor(evidence_weight) practised, never evidence_n; medium (older server): progress, no score', () => {
    const a = full(undefined);
    a.objective = { ...objective, vocabulary: { ...objective.vocabulary, confidence: 'medium', evidence_weight: 30.0 } };
    render(a);
    const grammar = q('ability-row-grammar')!.textContent!;
    expect(grammar).toContain('3.50');
    expect(grammar).toContain('41 questions practised');
    expect(grammar).not.toContain('120');
    expect(grammar).not.toContain('for reference only');
    expect(grammar).not.toContain('Latest attempt');
    const vocab = q('ability-row-vocabulary')!.textContent!;
    expect(vocab).toContain('Finding your level');
    expect(vocab).toContain('29 of 30 questions.'); // 30.0 while medium ⇒ 29
    expect(vocab).not.toContain('2.75');
    expect(vocab).not.toContain('77');
    expect(q('ability-level-vocabulary')).toBeNull();
  });

  it('objectiveCount floors the weight and caps medium at 29', () => {
    expect(objectiveCount({ score: 3, confidence: 'medium', evidence_n: 40, evidence_weight: 8.99 })).toBe(8);
    expect(objectiveCount({ score: 3, confidence: 'medium', evidence_n: 99, evidence_weight: 30 })).toBe(29);
    expect(objectiveCount({ score: 3, confidence: 'high', evidence_n: 99, evidence_weight: 30 })).toBe(30);
  });

  it('before 30 questions (Exam 0.26): the progress the server sends, no score, level, change or sparkline', () => {
    const a = full({ overall: chg(0.4), vocabulary: chg(0.4) });
    a.objective = { grammar: null, vocabulary: null };
    a.objective_progress = { grammar: { done: 12, needed: 30 }, vocabulary: { done: 0, needed: 30 } };
    render(a);
    expect(q('ability-placing-grammar')?.textContent).toBe('Finding your level');
    expect(q('ability-progress-grammar')?.textContent).toBe("12 of 30 questions. At 30 you'll see your score and level.");
    expect(q('ability-progress-vocabulary')?.textContent).toContain('0 of 30 questions.');
    for (const part of ['score', 'level', 'change', 'sparkline']) {
      expect(q(`ability-${part}-vocabulary`)).toBeNull();
    }
  });

  it('progress alone shows the rows; nothing practised at all stays on the empty line', () => {
    const none = { grammar: { done: 0, needed: 30 }, vocabulary: { done: 0, needed: 30 } };
    const cold = {
      overall: null,
      passport_overall: null,
      modalities: {},
      objective: { grammar: null, vocabulary: null },
      passport_trend: { days: 15, zone: 'UTC', points: points([]), change: {} },
    };
    expect(render(ability({ ...cold, objective_progress: none }))).toContain('No scores yet.');
    expect(q('ability-row-grammar')).toBeNull();
    render(ability({ ...cold, objective_progress: { ...none, grammar: { done: 3, needed: 30 } } }));
    expect(q('ability-progress-grammar')?.textContent).toContain('3 of 30');
  });

  it('null ⇒ a dash and objective.empty', () => {
    render(ability({ ...full(undefined), objective: { grammar: null, vocabulary: null } }));
    const grammar = q('ability-row-grammar')!.textContent!;
    expect(grammar).toContain('—');
    expect(grammar).toContain('Answer a few more questions to see this score.');
  });
});

describe('Progress (Exam 0.21)', () => {
  it('up: ▲ +delta in score-good, since the from_date, labelled change.up', () => {
    render(full({ overall: chg(0.42) }));
    const badge = q('ability-change-overall')!;
    expect(badge.getAttribute('data-direction')).toBe('up');
    expect(badge.className).toContain('text-exam-score-good');
    expect(badge.className).not.toMatch(/success|green|feedback/);
    expect(badge.querySelector('[aria-hidden="true"]')?.textContent).toBe('▲ +0.42 since Dec 9');
    expect(badge.querySelector('.sr-only')?.textContent).toBe('Up 0.42 since Dec 9');
  });

  it('down (0.22): ▼ and the signed delta, semibold in text-primary (never red); since in text-secondary', () => {
    render(full({ overall: chg(-0.3, '2026-12-12') }));
    const badge = q('ability-change-overall')!;
    expect(badge.getAttribute('data-direction')).toBe('down');
    expect(badge.className).toContain('text-workspace-text'); // color.text.primary
    expect(badge.className).toContain('font-semibold');
    expect(badge.className).not.toContain('text-workspace-secondary'); // ❌ Former (0.21)
    expect(badge.className).not.toMatch(/red|error|score-low|score-good/);
    expect(badge.querySelector('[aria-hidden="true"] span')?.className).toContain('text-workspace-secondary');
    expect(badge.querySelector('[aria-hidden="true"]')?.textContent).toBe('▼ −0.30 since Dec 12');
    expect(badge.querySelector('.sr-only')?.textContent).toBe('Down 0.30 since Dec 12');
  });

  it('flat (0.22): 0.00, no arrow, semibold in text-primary, labelled change.flat', () => {
    render(full({ overall: chg(0) }));
    const badge = q('ability-change-overall')!;
    expect(badge.getAttribute('data-direction')).toBe('flat');
    expect(badge.className).toContain('text-workspace-text');
    expect(badge.className).toContain('font-semibold');
    expect(badge.className).not.toContain('text-workspace-secondary');
    const visible = badge.querySelector('[aria-hidden="true"]')!.textContent!;
    expect(visible).toBe('0.00 since Dec 9');
    expect(visible).not.toMatch(/[▲▼]/);
    expect(badge.querySelector('.sr-only')?.textContent).toBe('No change since Dec 9');
  });

  it('null change ⇒ nothing in its place (overall and per skill)', () => {
    render(full({ overall: null, writing: null, speaking: null, grammar: null, vocabulary: null }));
    expect(container.querySelector('[data-testid^="ability-change-"]')).toBeNull();
    expect(container.textContent).not.toContain('since');
  });

  it("shows the server's delta, never one computed from the points", () => {
    // Points go 3.00 → 3.70 (+0.70); the server says +0.15 (it compares only like-for-like days).
    render(full({ overall: chg(0.15), writing: chg(-0.05), grammar: chg(0.2) }));
    expect(q('ability-change-overall')!.textContent).toContain('+0.15');
    expect(container.textContent).not.toContain('0.70');
    expect(q('ability-change-writing')!.textContent).toContain('−0.05');
    expect(q('ability-change-grammar')!.textContent).toContain('+0.20');
    expect(q('ability-change-speaking')).toBeNull();
    expect(q('ability-change-vocabulary')).toBeNull();
  });

  it('a sparkline per skill row, today marked; fewer than two scored days ⇒ not drawn', () => {
    render(full({ overall: chg(0.1) }));
    for (const skill of ['writing', 'grammar', 'vocabulary']) {
      const spark = q(`ability-sparkline-${skill}`);
      expect(spark, skill).not.toBeNull();
      expect(spark!.querySelector('text')).toBeNull(); // no axes or labels
      expect(spark!.querySelector('[data-testid="series-today"]')).not.toBeNull();
    }
    expect(q('ability-sparkline-speaking')).toBeNull(); // one scored day only
  });

  it('sparkline gaps for null days and the shared 0–6 range', () => {
    const writing: Array<number | null> = ramp(3, 0.1);
    writing[7] = null;
    const a = full({ overall: chg(0.1) });
    a.passport_trend!.points = points(ramp(3, 0.05), { writing, grammar: DATES.map(() => 6), vocabulary: DATES.map(() => 0) });
    render(a);
    const w = q('ability-sparkline-writing')!;
    expect(w.querySelectorAll('[data-testid="series-segment"]')).toHaveLength(2);
    const yOf = (id: string) =>
      Number((q(id)!.querySelector('polyline')!.getAttribute('points') ?? '').split(' ')[0].split(',')[1]);
    // Same scale for every row: 6 at the top (y = 0), 0 at the bottom.
    expect(yOf('ability-sparkline-grammar')).toBe(0);
    expect(yOf('ability-sparkline-vocabulary')).toBeGreaterThan(0);
  });

  it('two decimals everywhere', () => {
    render(full({ overall: chg(1), vocabulary: chg(-2) }));
    expect(q('ability-change-overall')!.textContent).toContain('+1.00');
    expect(q('ability-change-vocabulary')!.textContent).toContain('−2.00');
  });
});
