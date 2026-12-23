'use client';

/**
 * KAZI-1755 — the progress parts of the ability in Exam's Passport mode (kazispace-ui Exam 0.22, "Passport mode" →
 * "Ability" → "Overall chart", "Progress" and "Day by day"): the server's change, the overall chart, the per-skill
 * sparklines, and the day-by-day dialog either of them opens.
 */
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import { formatAbilityScore, formatSignedDelta } from '@/lib/english-tutor/ability-view';
import {
  formatShortDate,
  overallSeries,
  scoredDays,
  seriesSegments,
  type SeriesPoint,
} from '@/lib/english-tutor/passport-view';
import type { EnglishPassportChange, EnglishPassportSkill, EnglishPassportTrend } from '@/types/english-ability';

/** One row's 15 daily scores, as the server sent them, with their dates (oldest first, today last). */
export interface PassportSeries {
  values: ReadonlyArray<number | null>;
  dates: ReadonlyArray<string>;
}

/**
 * The server's change, ⛔ never recomputed from the points. Up: ▲ +delta in `color.exam.score-good` (⛔ not the
 * success colour). Down: ▼ and the signed delta, and flat: `0.00`, in `color.text.primary` (since 0.22; a dip is not
 * a failure, ⛔ never red). The arrow and the delta are semibold; only `change.since` is `color.text.secondary`.
 * ❌ Former (0.21): down and flat in `color.text.secondary`, too faint on the device check. `null` ⇒ nothing.
 */
export function ChangeBadge({
  change,
  testId,
  prominent = false,
}: {
  change: EnglishPassportChange | null;
  testId: string;
  prominent?: boolean;
}) {
  const t = useTranslations('english.ability.change');
  const locale = useLocale();
  if (!change || typeof change.delta !== 'number' || !Number.isFinite(change.delta)) return null;
  const rounded = Math.round(change.delta * 100) / 100;
  const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
  const date = formatShortDate(change.from_date, locale);
  const arrow = direction === 'up' ? '▲ ' : direction === 'down' ? '▼ ' : '';
  const label = t(direction, { delta: Math.abs(rounded).toFixed(2), date });
  return (
    <span
      data-testid={testId}
      data-direction={direction}
      className={`font-semibold tabular-nums ${prominent ? 'text-sm' : 'text-xs'} ${
        direction === 'up' ? 'text-exam-score-good' : 'text-workspace-text'
      }`}
    >
      <span aria-hidden="true">
        {arrow}
        {formatSignedDelta(rounded)}{' '}
        <span className="font-normal text-workspace-secondary">{t('since', { date })}</span>
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** One polyline per run of scored days (a run of one is a dot); today's point, when scored, is marked. */
function SeriesMarks({
  segments,
  todayIndex,
  dotRadius,
}: {
  segments: SeriesPoint[][];
  todayIndex: number;
  dotRadius: number;
}) {
  const today = segments.flat().find((p) => p.index === todayIndex);
  return (
    <>
      {segments.map((seg) =>
        seg.length > 1 ? (
          <polyline
            key={`l${seg[0].index}`}
            data-testid="series-segment"
            points={seg.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <circle
            key={`d${seg[0].index}`}
            data-testid="series-segment"
            cx={seg[0].x}
            cy={seg[0].y}
            r={dotRadius * 0.7}
            fill="currentColor"
          />
        )
      )}
      {today ? (
        <circle
          data-testid="series-today"
          cx={today.x}
          cy={today.y}
          r={dotRadius}
          fill="currentColor"
          stroke="white"
          strokeWidth={1.5}
        >
          <title>{formatAbilityScore(today.score)}</title>
        </circle>
      ) : null}
    </>
  );
}

const Y_TICKS = [0, 2, 4, 6];

/** Grid lines and 0–6 labels for a chart whose plot starts at `left` and is `plotW` × `plotH`. */
function YAxis({ left, plotW, plotH, fontSize }: { left: number; plotW: number; plotH: number; fontSize: number }) {
  return (
    <>
      {Y_TICKS.map((v) => {
        const y = plotH - (v / 6) * plotH;
        return (
          <g key={v}>
            <line x1={left} x2={left + plotW} y1={y} y2={y} stroke="#E5E7EB" strokeWidth={1} />
            <text x={left - 4} y={y + fontSize / 3} textAnchor="end" fontSize={fontSize} fill="#6B7280">
              {v}
            </text>
          </g>
        );
      })}
    </>
  );
}

/** A trigger for the day-by-day dialog: at least 44px tall (`size.touch-target`), named `detail.open`. */
function DayByDay({
  name,
  score,
  change,
  series,
  testId,
  children,
}: {
  name: string;
  score: string;
  change: EnglishPassportChange | null;
  series: PassportSeries;
  testId: string;
  children: ReactNode;
}) {
  const t = useTranslations('english.ability.detail');
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-testid={`${testId}-open`}
        aria-label={t('open', { name })}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="block min-h-[44px] w-full rounded-md text-left hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {children}
      </button>
      {open ? (
        <DayByDayDialog name={name} score={score} change={change} series={series} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

const OVERALL_W = 280;
const OVERALL_H = 96;
const OVERALL_LEFT = 18;
const OVERALL_BOTTOM = 16;

/**
 * Exam 0.19 "Overall chart" — the passport overall over the last 15 days: y 0–6, today last, a gap for a `null` day
 * (⛔ never 0). Every point `null` ⇒ `trendEmpty` in place of the chart (and nothing to open). Since 0.22 the drawn
 * chart opens "Day by day".
 */
export function OverallChart({
  trend,
  name,
  score,
  change,
}: {
  trend: EnglishPassportTrend;
  name: string;
  score: string;
  change: EnglishPassportChange | null;
}) {
  const t = useTranslations('english.ability');
  const locale = useLocale();
  const values = overallSeries(trend);
  if (scoredDays(values) === 0) {
    return (
      <p data-testid="ability-trend-empty" className="text-xs text-gray-500">
        {t('trendEmpty')}
      </p>
    );
  }
  const plotW = OVERALL_W - OVERALL_LEFT - 6;
  const plotH = OVERALL_H - OVERALL_BOTTOM - 6;
  const segments = seriesSegments(values, { width: plotW, height: plotH });
  const lastIndex = values.length - 1;
  const first = trend.points[0]?.date;
  const last = trend.points[lastIndex]?.date;
  return (
    <figure data-testid="ability-trend" className="space-y-1">
      <figcaption className="text-xs text-gray-500">{t('trendCaption')}</figcaption>
      <DayByDay
        name={name}
        score={score}
        change={change}
        series={{ values, dates: trend.points.map((p) => p.date) }}
        testId="ability-trend"
      >
        <svg viewBox={`0 0 ${OVERALL_W} ${OVERALL_H}`} className="h-28 w-full text-primary" aria-hidden="true">
          <g transform="translate(0 6)">
            <YAxis left={OVERALL_LEFT} plotW={plotW} plotH={plotH} fontSize={9} />
            <g transform={`translate(${OVERALL_LEFT} 0)`} data-testid="ability-trend-series">
              <SeriesMarks segments={segments} todayIndex={lastIndex} dotRadius={3} />
            </g>
            {first ? (
              <text x={OVERALL_LEFT} y={plotH + 13} fontSize={9} fill="#6B7280">
                {formatShortDate(first, locale)}
              </text>
            ) : null}
            {last ? (
              <text x={OVERALL_LEFT + plotW} y={plotH + 13} textAnchor="end" fontSize={9} fill="#6B7280">
                {formatShortDate(last, locale)}
              </text>
            ) : null}
          </g>
        </svg>
      </DayByDay>
    </figure>
  );
}

/** Since 0.22: at least 96 × 28px, a line at least 2px wide, today's point at least 6px across. */
export const SPARKLINE_W = 160;
export const SPARKLINE_H = 32;
const SPARKLINE_PAD = 4;
export const SPARKLINE_TODAY_R = 3.5;

/**
 * Exam 0.21 / 0.22 "Progress" — a skill's 15 daily scores: no axes or labels, the shared 0–6 range, gaps for `null`
 * days, today's point marked, in `color.action.primary`. Drawn at its own pixel size (viewBox = size, no stretch), so
 * the today dot is a real circle. Fewer than two scored days ⇒ not drawn, and nothing to open.
 */
export function PassportSparkline({
  series,
  skill,
  name,
  score,
  change,
}: {
  series: PassportSeries;
  skill: EnglishPassportSkill;
  name: string;
  score: string;
  change: EnglishPassportChange | null;
}) {
  if (scoredDays(series.values) < 2) return null;
  const segments = seriesSegments(series.values, {
    width: SPARKLINE_W - 2 * SPARKLINE_PAD,
    height: SPARKLINE_H - 2 * SPARKLINE_PAD,
  });
  return (
    <DayByDay name={name} score={score} change={change} series={series} testId={`ability-sparkline-${skill}`}>
      <span className="flex min-h-[44px] items-center">
        <svg
          data-testid={`ability-sparkline-${skill}`}
          width={SPARKLINE_W}
          height={SPARKLINE_H}
          viewBox={`0 0 ${SPARKLINE_W} ${SPARKLINE_H}`}
          className="shrink-0 text-primary"
          aria-hidden="true"
        >
          <g transform={`translate(${SPARKLINE_PAD} ${SPARKLINE_PAD})`}>
            <SeriesMarks segments={segments} todayIndex={series.values.length - 1} dotRadius={SPARKLINE_TODAY_R} />
          </g>
        </svg>
      </span>
    </DayByDay>
  );
}

const DETAIL_W = 320;
const DETAIL_H = 200;
const DETAIL_LEFT = 24;
const DETAIL_RIGHT = 8;
const DETAIL_TOP = 10;
const DETAIL_BOTTOM = 22;

/**
 * Exam 0.22 "Day by day" — a bottom sheet on narrow screens, a centred dialog on wide ones, over a dimmed page.
 * Top to bottom: the row's name, its score and change as on the row, a large 15-day chart (0–6 axis with labels,
 * first and last dates, gaps for `null` days), `detail.hint`, then the selected day's line. The chart is split into
 * 15 equal columns (a radio group); it opens with today selected; ←/→ move the selection. Closes with
 * `common.close`, the backdrop or Esc; focus returns to the opener. The numbers are the server's points as sent.
 */
function DayByDayDialog({
  name,
  score,
  change,
  series,
  onClose,
}: {
  name: string;
  score: string;
  change: EnglishPassportChange | null;
  series: PassportSeries;
  onClose: () => void;
}) {
  const t = useTranslations('english.ability.detail');
  const tAbility = useTranslations('english.ability');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const count = series.values.length;
  const [selected, setSelected] = useState(count - 1);
  const dialogRef = useRef<HTMLDivElement>(null);
  const todayRef = useRef<HTMLButtonElement | null>(null);
  const columnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useDialogFocusTrap({ open: true, onClose, dialogRef, initialFocusRef: todayRef });

  const dayLine = (i: number) => {
    const date = formatShortDate(series.dates[i] ?? '', locale);
    const v = series.values[i];
    return typeof v === 'number' && Number.isFinite(v)
      ? t('day', { date, score: formatAbilityScore(v) })
      : t('noScore', { date });
  };

  const plotW = DETAIL_W - DETAIL_LEFT - DETAIL_RIGHT;
  const plotH = DETAIL_H - DETAIL_TOP - DETAIL_BOTTOM;
  const colW = count > 0 ? plotW / count : plotW;
  // Each point sits at the centre of its column.
  const segments = seriesSegments(series.values, { width: plotW - colW, height: plotH });
  const selX = DETAIL_LEFT + colW * (selected + 0.5);
  const selV = series.values[selected];
  const selY = typeof selV === 'number' ? plotH - (Math.min(Math.max(selV, 0), 6) / 6) * plotH : null;

  const move = (next: number) => {
    const i = Math.min(Math.max(next, 0), count - 1);
    setSelected(i);
    columnRefs.current[i]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      move(selected - 1);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      move(selected + 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      move(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      move(count - 1);
    }
  };

  // Exam 0.22 "Choosing a day": on a touch screen, dragging a finger across the chart selects the day under it.
  // Touch and pen only; a mouse click goes to the column button, as before.
  const onPointerSelect = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!(rect.width > 0) || count === 0) return;
    const i = Math.min(Math.max(Math.floor(((e.clientX - rect.left) / rect.width) * count), 0), count - 1);
    setSelected(i);
  };

  if (typeof document === 'undefined') return null;
  const first = series.dates[0];
  const last = series.dates[count - 1];

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      role="presentation"
    >
      <button
        type="button"
        data-testid="day-detail-backdrop"
        className="absolute inset-0 cursor-default"
        aria-label={tCommon('close')}
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        data-testid="day-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby="day-detail-title"
        className="relative max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-2xl"
      >
        <button
          type="button"
          data-testid="day-detail-close"
          onClick={onClose}
          aria-label={tCommon('close')}
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full text-workspace-muted hover:bg-gray-100 hover:text-workspace-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
        <h2 id="day-detail-title" className="pr-12 text-base font-semibold text-workspace-text">
          {name}
        </h2>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span data-testid="day-detail-score" className="text-2xl font-semibold tabular-nums text-kazi-navy">
            {score}
            <span className="ml-1 text-xs font-normal text-gray-500">{tAbility('outOf')}</span>
          </span>
          <ChangeBadge change={change} testId="day-detail-change" prominent />
        </p>

        <div className="relative mt-4">
          <svg
            data-testid="day-detail-chart"
            viewBox={`0 0 ${DETAIL_W} ${DETAIL_H}`}
            className="h-auto w-full text-primary"
            aria-hidden="true"
          >
            <g transform={`translate(0 ${DETAIL_TOP})`}>
              <YAxis left={DETAIL_LEFT} plotW={plotW} plotH={plotH} fontSize={10} />
              <line
                data-testid="day-detail-marker"
                x1={selX}
                x2={selX}
                y1={0}
                y2={plotH}
                stroke="currentColor"
                strokeOpacity={0.35}
                strokeWidth={1.5}
              />
              <g transform={`translate(${DETAIL_LEFT + colW / 2} 0)`}>
                <SeriesMarks segments={segments} todayIndex={count - 1} dotRadius={3.5} />
              </g>
              {selY != null ? (
                <circle
                  data-testid="day-detail-selected-point"
                  cx={selX}
                  cy={selY}
                  r={5}
                  fill="white"
                  stroke="currentColor"
                  strokeWidth={2.5}
                />
              ) : null}
              {first ? (
                <text x={DETAIL_LEFT} y={plotH + 16} fontSize={10} fill="#6B7280">
                  {formatShortDate(first, locale)}
                </text>
              ) : null}
              {last ? (
                <text x={DETAIL_LEFT + plotW} y={plotH + 16} textAnchor="end" fontSize={10} fill="#6B7280">
                  {formatShortDate(last, locale)}
                </text>
              ) : null}
            </g>
          </svg>
          {/* 15 equal columns over the plot, each as tall as the chart. */}
          <div
            role="radiogroup"
            aria-label={name}
            data-testid="day-detail-columns"
            onKeyDown={onKeyDown}
            onPointerDown={onPointerSelect}
            onPointerMove={onPointerSelect}
            className="absolute inset-y-0 flex"
            style={{
              left: `${(DETAIL_LEFT / DETAIL_W) * 100}%`,
              width: `${(plotW / DETAIL_W) * 100}%`,
              // A vertical drag still scrolls the sheet; a horizontal one picks days.
              touchAction: 'pan-y',
            }}
          >
            {series.values.map((_, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={i === selected}
                aria-label={dayLine(i)}
                data-testid={`day-detail-column-${i}`}
                tabIndex={i === selected ? 0 : -1}
                ref={(el) => {
                  columnRefs.current[i] = el;
                  if (i === count - 1) todayRef.current = el;
                }}
                onClick={() => setSelected(i)}
                className="h-full flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
              />
            ))}
          </div>
        </div>

        <p className="mt-3 text-xs text-gray-500">{t('hint')}</p>
        <p data-testid="day-detail-selected" aria-live="polite" className="mt-1 text-sm font-medium tabular-nums text-workspace-text">
          {dayLine(selected)}
        </p>
      </div>
    </div>,
    document.body
  );
}
