/**
 * @vitest-environment jsdom
 *
 * KAZI-1755 — kazispace-ui Exam 0.22, Passport mode → Ability: the sparkline's minimum size and weight ("Progress")
 * and "Day by day": a tap on the overall chart or a skill's sparkline opens a dialog with a large 15-day chart split
 * into 15 columns, today selected on opening, ←/→ moving the selection, closing with Close, the backdrop or Esc.
 * Rendered for real with the English messages.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '@/lib/i18n/en.json';
import type { EnglishAbilityState } from '@/hooks/use-english-ability';
import type { EnglishAbility, EnglishPassportTrendPoint } from '@/types/english-ability';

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

const DATES = Array.from({ length: 15 }, (_, i) => `2026-12-${String(i + 9).padStart(2, '0')}`);
// Server points as sent — odd values, so a computed number could not match them by accident.
const OVERALL = [3.01, 3.07, null, 3.13, 3.2, 3.26, 3.31, null, 3.4, 3.47, 3.5, 3.58, 3.6, 3.66, 3.71];
const WRITING = [3.5, 3.52, 3.55, 3.61, null, 3.64, 3.7, 3.72, 3.75, 3.8, 3.83, 3.85, 3.88, 3.9, 3.89];

function ability(): EnglishAbility {
  const points: EnglishPassportTrendPoint[] = DATES.map((date, i) => ({
    date,
    overall: OVERALL[i],
    skills: {
      writing: WRITING[i],
      speaking: i === 14 ? 4 : null, // one scored day ⇒ no sparkline, nothing to tap
      grammar: 3 + i * 0.01,
      vocabulary: null,
    },
  }));
  return {
    ...(fixture.populated as unknown as EnglishAbility),
    passport_overall: 3.71,
    objective: {
      grammar: { score: 3.14, confidence: 'high', evidence_n: 50, evidence_weight: 40 },
      vocabulary: null,
    },
    passport_trend: {
      days: 15,
      zone: 'UTC',
      points,
      change: {
        overall: { from_date: '2026-12-09', from: 3.01, to: 3.71, delta: 0.7 },
        writing: { from_date: '2026-12-09', from: 3.5, to: 3.89, delta: 0.39 },
        speaking: null,
        grammar: { from_date: '2026-12-09', from: 3, to: 3.14, delta: 0 },
        vocabulary: null,
      },
    },
  };
}

function render(a: EnglishAbility = ability()) {
  nextState = { kind: 'ready', ability: a };
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <EnglishAbilitySection variant="passport" />
      </NextIntlClientProvider>
    );
  });
}

const q = (id: string) => document.body.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const dialog = () => q('day-detail');
const selectedLine = () => q('day-detail-selected')?.textContent;
const key = (k: string) =>
  act(() => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  });

describe('Sparkline size and weight (Exam 0.22 "Progress")', () => {
  it('at least 96 × 28px, a line at least 2px, today at least 6px across, a real circle (no stretch)', () => {
    render();
    for (const skill of ['writing', 'grammar']) {
      const svg = q(`ability-sparkline-${skill}`)!;
      expect(Number(svg.getAttribute('width'))).toBeGreaterThanOrEqual(96);
      expect(Number(svg.getAttribute('height'))).toBeGreaterThanOrEqual(28);
      // The viewBox is the pixel size: one user unit = 1px, so nothing is stretched.
      expect(svg.getAttribute('viewBox')).toBe(`0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
      expect(svg.getAttribute('preserveAspectRatio')).toBeNull();
      expect(svg.getAttribute('class')).toContain('text-primary'); // color.action.primary
      for (const line of Array.from(svg.querySelectorAll('polyline'))) {
        expect(Number(line.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(2);
      }
      const today = svg.querySelector('[data-testid="series-today"]')!;
      expect(2 * Number(today.getAttribute('r'))).toBeGreaterThanOrEqual(6);
    }
  });
});

describe('Day by day (Exam 0.22)', () => {
  it('the overall chart opens it: name, score and change as on the row, chart, hint, today selected', () => {
    render();
    const opener = q('ability-trend-open')!;
    expect(opener.tagName).toBe('BUTTON');
    expect(opener.getAttribute('aria-label')).toBe('Overall: see each day');
    expect(opener.className).toContain('min-h-[44px]');
    expect(dialog()).toBeNull();
    act(() => opener.click());
    const d = dialog()!;
    expect(d.getAttribute('role')).toBe('dialog');
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(d.querySelector('h2')?.textContent).toBe('Overall');
    expect(q('day-detail-score')?.textContent).toContain('3.71');
    expect(q('day-detail-change')?.textContent).toContain('+0.70');
    expect(d.textContent).toContain('Tap a day to see its score');
    // Order: name, score, chart, hint, selected day.
    const order = ['day-detail-score', 'day-detail-chart', 'day-detail-selected'].map((id) => q(id)!);
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Large chart: 0–6 labels, first and last dates.
    const labels = Array.from(q('day-detail-chart')!.querySelectorAll('text')).map((t) => t.textContent);
    expect(labels).toEqual(expect.arrayContaining(['0', '2', '4', '6', 'Dec 9', 'Dec 23']));
    // Gaps for null days: 3 runs ([0,1] [3..6] [8..14]).
    expect(q('day-detail-chart')!.querySelectorAll('[data-testid="series-segment"]')).toHaveLength(3);
    // 15 columns, today selected and focused.
    const cols = d.querySelectorAll('[role="radio"]');
    expect(cols).toHaveLength(15);
    expect(cols[14].getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(cols[14]);
    expect(selectedLine()).toBe('Dec 23: 3.71');
    expect(cols[14].getAttribute('aria-label')).toBe('Dec 23: 3.71');
    expect(q('day-detail-selected-point')).not.toBeNull();
  });

  it('a click on a column selects that day; a null day reads noScore and has no point', () => {
    render();
    act(() => q('ability-trend-open')!.click());
    act(() => q('day-detail-column-4')!.click());
    expect(selectedLine()).toBe('Dec 13: 3.20');
    expect(q('day-detail-column-4')!.getAttribute('aria-checked')).toBe('true');
    expect(q('day-detail-column-14')!.getAttribute('aria-checked')).toBe('false');
    act(() => q('day-detail-column-2')!.click());
    expect(selectedLine()).toBe('Dec 11: no score yet');
    expect(q('day-detail-column-2')!.getAttribute('aria-label')).toBe('Dec 11: no score yet');
    expect(q('day-detail-selected-point')).toBeNull();
    expect(q('day-detail-marker')).not.toBeNull();
  });

  it('← and → move the selection (and focus), stopping at the ends', () => {
    render();
    act(() => q('ability-trend-open')!.click());
    key('ArrowRight');
    expect(selectedLine()).toBe('Dec 23: 3.71');
    key('ArrowLeft');
    expect(selectedLine()).toBe('Dec 22: 3.66');
    expect(document.activeElement).toBe(q('day-detail-column-13'));
    key('ArrowLeft');
    key('ArrowLeft');
    expect(selectedLine()).toBe('Dec 20: 3.58');
  });

  it('on a touch screen, dragging a finger across the chart selects the day under it', () => {
    render();
    act(() => q('ability-trend-open')!.click());
    const columns = q('day-detail-columns')!;
    expect(columns.style.touchAction).toBe('pan-y');
    // 15 columns of 20px from x = 100.
    columns.getBoundingClientRect = () =>
      ({ left: 100, right: 400, width: 300, top: 0, bottom: 200, height: 200, x: 100, y: 0, toJSON: () => ({}) }) as DOMRect;
    // jsdom has no PointerEvent: a MouseEvent with pointerType carries what React reads.
    const pointer = (type: string, clientX: number, pointerType = 'touch') => {
      const e = new MouseEvent(type, { bubbles: true, clientX });
      Object.defineProperty(e, 'pointerType', { value: pointerType });
      act(() => {
        columns.dispatchEvent(e);
      });
    };
    pointer('pointerdown', 185); // column 4
    expect(selectedLine()).toBe('Dec 13: 3.20');
    pointer('pointermove', 205); // column 5
    expect(selectedLine()).toBe('Dec 14: 3.26');
    pointer('pointermove', 150); // column 2, a null day
    expect(selectedLine()).toBe('Dec 11: no score yet');
    pointer('pointermove', 9999); // clamped to today
    expect(selectedLine()).toBe('Dec 23: 3.71');
    pointer('pointermove', -50); // clamped to the first day
    expect(selectedLine()).toBe('Dec 9: 3.01');
    expect(q('day-detail-column-0')!.getAttribute('aria-checked')).toBe('true');
    // A mouse moving over the chart selects nothing; it clicks a column instead.
    pointer('pointermove', 205, 'mouse');
    expect(selectedLine()).toBe('Dec 9: 3.01');
  });

  it('Esc closes it, and focus is back on the opener', () => {
    render();
    const opener = q('ability-trend-open')!;
    act(() => opener.focus());
    act(() => opener.click());
    expect(dialog()).not.toBeNull();
    expect(document.activeElement).not.toBe(opener);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("a skill's sparkline opens it with that skill's points, as sent", () => {
    render();
    const opener = q('ability-sparkline-writing-open')!;
    expect(opener.getAttribute('aria-label')).toBe('Writing: see each day');
    act(() => opener.click());
    expect(dialog()!.querySelector('h2')?.textContent).toBe('Writing');
    expect(q('day-detail-score')?.textContent).toContain('3.89');
    expect(q('day-detail-change')?.textContent).toContain('+0.39');
    expect(selectedLine()).toBe('Dec 23: 3.89');
    act(() => q('day-detail-column-4')!.click());
    expect(selectedLine()).toBe('Dec 13: no score yet');
    act(() => q('day-detail-column-3')!.click());
    expect(selectedLine()).toBe('Dec 12: 3.61');
  });

  it('a grammar sparkline opens it too, with a flat change', () => {
    render();
    act(() => q('ability-sparkline-grammar-open')!.click());
    expect(dialog()!.querySelector('h2')?.textContent).toBe('Grammar');
    expect(q('day-detail-change')?.getAttribute('data-direction')).toBe('flat');
  });

  it.each([
    ['Esc', () => key('Escape')],
    ['the backdrop', () => act(() => q('day-detail-backdrop')!.click())],
    ['Close', () => act(() => q('day-detail-close')!.click())],
  ])('closes with %s, and focus returns to the opener', (_, close) => {
    render();
    const opener = q('ability-sparkline-writing-open')!;
    act(() => opener.focus());
    act(() => opener.click());
    expect(dialog()).not.toBeNull();
    expect(q('day-detail-close')!.getAttribute('aria-label')).toBe('Close');
    close();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('a row with no sparkline has nothing to tap; an empty overall chart has nothing to tap', () => {
    render();
    expect(q('ability-sparkline-speaking')).toBeNull();
    expect(q('ability-sparkline-speaking-open')).toBeNull();
    expect(q('ability-row-speaking')!.querySelector('button')).toBeNull();
    expect(q('ability-row-vocabulary')!.querySelector('button')).toBeNull();
    const a = ability();
    a.passport_trend!.points = a.passport_trend!.points.map((p) => ({ ...p, overall: null }));
    render(a);
    expect(q('ability-trend-empty')).not.toBeNull();
    expect(q('ability-trend-open')).toBeNull();
  });
});
