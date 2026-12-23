'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { useEnglishAbility } from '@/hooks/use-english-ability';
import { dimensionLabel } from '@/lib/english-tutor/dimension-label';
import {
  formatAbilityScore,
  formatSignedDelta,
  latestGradingMessageId,
  latestPoint,
  localizedText,
  masteryPercent,
  showsWindow,
  sparklinePath,
  trendLabel,
} from '@/lib/english-tutor/ability-view';
import {
  formatShortDate,
  objectiveCount,
  overallSeries,
  passportDisplay,
  scoredDays,
  seriesSegments,
  type SeriesPoint,
} from '@/lib/english-tutor/passport-view';
import { useSpaceStore } from '@/lib/store';
import type {
  EnglishAbility,
  EnglishAbilityModality,
  EnglishAbilityModalityId,
  EnglishAbilityWeakTag,
  EnglishPassportChange,
  EnglishPassportObjectiveCell,
  EnglishPassportObjectiveSkill,
  EnglishPassportSkill,
  EnglishPassportTrend,
} from '@/types/english-ability';

const MODALITY_ORDER: EnglishAbilityModalityId[] = ['writing', 'speaking'];
const OBJECTIVE_ORDER: EnglishPassportObjectiveSkill[] = ['grammar', 'vocabulary'];

interface EnglishAbilitySectionProps {
  /**
   * The English Space whose chat 「练这个」 sends into. Absent in Studio (KAZI-1171): the
   * section is read-only there — no practice buttons, no refresh on a Space's grading.
   */
  spaceId?: string;
  /**
   * KAZI-1695 (kazispace-ui Exam 0.17.3, "Ability"): `passport` is Exam's Passport mode, read-only and compact —
   * overall, writing and speaking (current, latest, dimensions), the weakest points (name · mastery · attempts).
   * No trend, no "last N" range, no trend line and no skill-area prefix; Try again is `common.tryAgain`.
   * The English Space's panel (`panel`, the default) keeps all of them.
   * KAZI-1755 (Exam 0.19 / 0.21): `passport` also shows the passport overall with its 15-day chart, grammar and
   * vocabulary rows, and the server's change plus a sparkline per row — each only when the server sends it
   * (see `passportDisplay`). The panel variant reads none of the new fields.
   */
  variant?: 'panel' | 'passport';
}

/**
 * KAZI-1069 — ET ability block, the top section of the IELTS「英语练习」panel
 * (Owen 2026-10-13: one tab with EPP, not a separate「能力」tab). Capability §5.5.5:
 * passive — it mounts only when the user opens the panel, never auto-opens after
 * grading, never writes into the chat. Gate off / no route ⇒ renders nothing.
 */
export function EnglishAbilitySection({ spaceId, variant = 'panel' }: EnglishAbilitySectionProps) {
  const t = useTranslations('english.ability');
  const tStates = useTranslations('states');
  const tCommon = useTranslations('common');
  const compact = variant === 'passport';
  const refreshKey = useSpaceStore((s) =>
    spaceId ? latestGradingMessageId(s.getSpaceSlice(spaceId).messages) : null
  );
  const { state, refetch } = useEnglishAbility({ enabled: true, refreshKey });

  // Nothing until we know: where the backend gate is off the 503 would otherwise flash a
  // skeleton and then collapse, shifting EPP up (#232 review ⚪ · Owen 2026-10-13「remove it」).
  if (state.kind === 'unavailable' || state.kind === 'loading') return null;

  return (
    <section
      aria-labelledby="english-ability-heading"
      className="shrink-0 border-b border-gray-200/80"
    >
      <div className="px-4 pt-3">
        <h3 id="english-ability-heading" className="text-sm font-semibold text-kazi-navy">
          {t('title')}
        </h3>
        <p className="text-xs text-gray-500">{t('hint')}</p>
      </div>

      {state.kind === 'error' ? (
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <p className="text-sm text-red-600">{t('error')}</p>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>
            {compact ? tCommon('tryAgain') : tStates('retry')}
          </Button>
        </div>
      ) : null}

      {state.kind === 'ready' ? <AbilityBody ability={state.ability} spaceId={spaceId} compact={compact} /> : null}
    </section>
  );
}

function AbilityBody({
  ability,
  spaceId,
  compact,
}: {
  ability: EnglishAbility;
  spaceId?: string;
  compact: boolean;
}) {
  const t = useTranslations('english.ability');
  // KAZI-1755: the English Space's panel stays on the 0.18 reading of the response, whatever the server sends.
  const display = compact ? passportDisplay(ability) : '0.18';
  const trend = display === '0.18' ? null : (ability.passport_trend ?? null);
  const change = display === '0.21' ? (trend?.change ?? null) : null;
  const objective = display === '0.18' ? null : (ability.objective ?? {});
  const overallScore = display === '0.18' ? ability.overall : (ability.passport_overall ?? null);
  const skillSeries = (skill: EnglishPassportSkill) =>
    display === '0.21' && trend ? trend.points.map((p) => p.skills?.[skill] ?? null) : null;
  const hasAny =
    MODALITY_ORDER.some((m) => ability.modalities[m]) ||
    (objective != null && OBJECTIVE_ORDER.some((s) => objective[s]));
  // KAZI-1083: mastery comes from practice evidence, not scores — a grammar-only learner has
  // weak tags and no score yet, so the block shows in the score cold start too.
  const weak = <WeakTags weak={ability.weak_tags} spaceId={spaceId} compact={compact} />;

  if (overallScore == null && !hasAny) {
    // Cold start (AC-P3): copy only — ⛔ no placement-test entry.
    return (
      <>
        <p className="px-4 py-4 text-sm text-gray-600">{t('empty')}</p>
        {ability.weak_tags ? <div className="px-4 pb-4">{weak}</div> : null}
      </>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm text-gray-600">{t('overall')}</span>
        <span className="flex flex-wrap items-baseline justify-end gap-x-2">
          <span data-testid="ability-overall" className="text-2xl font-semibold tabular-nums text-kazi-navy">
            {formatAbilityScore(overallScore)}
            <span className="ml-1 text-xs font-normal text-gray-500">{t('outOf')}</span>
          </span>
          <ChangeBadge change={change?.overall ?? null} testId="ability-change-overall" prominent />
        </span>
      </div>
      {trend ? <OverallChart trend={trend} /> : null}
      {MODALITY_ORDER.map((m) => (
        <ModalityCard
          key={m}
          id={m}
          modality={ability.modalities[m] ?? null}
          compact={compact}
          change={change?.[m] ?? null}
          series={skillSeries(m)}
        />
      ))}
      {objective
        ? OBJECTIVE_ORDER.map((s) => (
            <ObjectiveRow
              key={s}
              id={s}
              cell={objective[s] ?? null}
              change={change?.[s] ?? null}
              series={skillSeries(s)}
            />
          ))
        : null}
      {weak}
    </div>
  );
}

/**
 * KAZI-1083 — the weakest three (Capability §5.5.5 / §5.5.6 v1.0.24). `null` ⇒ nothing (switch
 * off / readings incomplete); `[]` ⇒ one hint line. 「练这个」 hands the backend's own
 * `et_next_practice` action to this space's chat — the same send as the graded-turn button
 * (ET SSOT v1.98 ①); the panel never sends on its own.
 */
function WeakTags({
  weak,
  spaceId,
  compact,
}: {
  weak: EnglishAbilityWeakTag[] | null | undefined;
  spaceId?: string;
  compact: boolean;
}) {
  const t = useTranslations('english.ability.weak');
  const locale = useLocale();
  const tArea = useTranslations('english.ability.area');
  const isSending = useSpaceStore((s) => (spaceId ? s.getSpaceSlice(spaceId).isSending : false));
  const requestSpaceAction = useSpaceStore((s) => s.requestSpaceAction);

  if (!weak) return null;

  return (
    <section aria-labelledby="english-weak-heading" className="space-y-2">
      <div>
        <h3 id="english-weak-heading" className="text-sm font-medium text-gray-800">
          {t('title')}
        </h3>
        <p className="text-xs text-gray-500">{t('hint')}</p>
      </div>
      {weak.length === 0 ? (
        <p className="text-xs text-gray-500">{t('empty')}</p>
      ) : (
        <ul className="space-y-2">
          {weak.map((w) => {
            const name = localizedText(w.label, locale) || w.tag;
            const percent = masteryPercent(w.p_mastery);
            const area = !compact && tArea.has(w.skill_area) ? tArea(w.skill_area) : null;
            return (
              <li key={w.tag} className="rounded-lg border border-gray-200 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-800">{name}</p>
                    <p className="text-xs text-gray-500">
                      {area ? `${area} · ` : ''}
                      {t('evidence', { count: w.obs_count })}
                    </p>
                  </div>
                  {spaceId ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0"
                      disabled={isSending}
                      aria-label={t('practiceAria', { name })}
                      onClick={() => requestSpaceAction(spaceId, w.action)}
                    >
                      {t('practice')}
                    </Button>
                  ) : null}
                </div>
                <div
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  aria-label={t('mastery', { percent })}
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-100"
                >
                  <div className="h-full rounded-full bg-kazi-navy" style={{ width: `${percent}%` }} />
                </div>
                <p className="mt-1 text-xs tabular-nums text-gray-500">{t('mastery', { percent })}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ModalityCard({
  id,
  modality,
  compact,
  change = null,
  series = null,
}: {
  id: EnglishAbilityModalityId;
  modality: EnglishAbilityModality | null;
  compact: boolean;
  /** KAZI-1755 (Exam 0.21 "Progress"), Passport mode only. */
  change?: EnglishPassportChange | null;
  series?: ReadonlyArray<number | null> | null;
}) {
  const t = useTranslations('english.ability');
  const tEnvelope = useTranslations('english.envelope');
  const name = t(`modality.${id}`);

  if (!modality) {
    return (
      <section data-testid={`ability-row-${id}`} className="rounded-lg border border-gray-200 p-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-medium text-gray-800">{name}</h3>
          <span className="text-sm text-gray-400">—</span>
        </div>
        <p className="mt-1 text-xs text-gray-500">{t('modalityEmpty')}</p>
        {series ? <PassportSparkline values={series} skill={id} label={t('trendLine', { name })} /> : null}
      </section>
    );
  }

  const trend = compact ? null : trendLabel(tEnvelope, modality.trend);
  const latest = latestPoint(modality);

  return (
    <section data-testid={`ability-row-${id}`} className="space-y-2 rounded-lg border border-gray-200 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-gray-800">{name}</h3>
        <span className="flex flex-wrap items-baseline justify-end gap-x-2">
          <span className="text-lg font-semibold tabular-nums text-gray-900">
            {formatAbilityScore(modality.current)}
          </span>
          <ChangeBadge change={change} testId={`ability-change-${id}`} />
        </span>
      </div>

      <dl className="space-y-1 text-xs text-gray-600">
        {trend ? (
          <div className="flex justify-between gap-2">
            <dt>{tEnvelope('progressTrend')}</dt>
            <dd className="font-medium text-gray-800">{trend}</dd>
          </div>
        ) : null}
        {!compact && showsWindow(modality) ? (
          <div className="flex justify-between gap-2">
            <dt>{tEnvelope('progressWindow', { count: modality.window.n })}</dt>
            <dd className="font-medium tabular-nums text-gray-800">
              {tEnvelope('progressWindowRange', {
                from: formatAbilityScore(modality.window.from),
                to: formatAbilityScore(modality.window.to),
                delta: formatSignedDelta(modality.window.delta),
              })}
            </dd>
          </div>
        ) : null}
        {latest ? (
          <div className="flex justify-between gap-2">
            <dt>{t('latest')}</dt>
            <dd className="font-medium tabular-nums text-gray-800">
              {formatAbilityScore(latest.score)}
            </dd>
          </div>
        ) : null}
      </dl>

      {modality.dimensions.length > 0 ? (
        <div className="space-y-1">
          {/* KAZIOP-41: the mean of up to the last 3 attempts that carry dimensions (ET Capability §5.5.4),
              not the breakdown of 「最近一次」 above — without this line they read as that attempt's scores. */}
          <p className="text-xs text-gray-500">{t('dimensionsAverage')}</p>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {modality.dimensions.map((d) => (
              <li key={d.id} className="flex justify-between gap-2">
                <span className="text-gray-600">
                  {dimensionLabel(tEnvelope, { key: d.id, label: d.label })}
                </span>
                <span className="tabular-nums text-gray-800">{formatAbilityScore(d.score)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {compact ? null : <Sparkline modality={modality} label={t('trendLine', { name })} />}
      {compact && series ? <PassportSparkline values={series} skill={id} label={t('trendLine', { name })} /> : null}
    </section>
  );
}

const SPARK_W = 240;
const SPARK_H = 40;

function Sparkline({ modality, label }: { modality: EnglishAbilityModality; label: string }) {
  const pts = sparklinePath(modality.points, { width: SPARK_W, height: SPARK_H });
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  return (
    <svg
      viewBox={`-6 -6 ${SPARK_W + 12} ${SPARK_H + 12}`}
      className="h-12 w-full text-kazi-navy"
      role="img"
      aria-label={label}
    >
      <polyline
        points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={8} fill="transparent">
          <title>{formatAbilityScore(p.score)}</title>
        </circle>
      ))}
      <circle cx={last.x} cy={last.y} r={4} fill="currentColor" stroke="white" strokeWidth={2} />
    </svg>
  );
}

/**
 * KAZI-1755 (Exam 0.21 "Progress") — the server's change, ⛔ never recomputed from the points. Up: ▲ +delta in
 * `color.exam.score-good` (⛔ not the success colour). Down: ▼ and the signed delta, and flat: `0.00`, both in
 * `color.text.secondary` (a dip is not a failure). Then `change.since` with `from_date`. `null` ⇒ nothing.
 */
function ChangeBadge({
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
      className={`tabular-nums ${prominent ? 'text-sm font-semibold' : 'text-xs font-medium'} ${
        direction === 'up' ? 'text-exam-score-good' : 'text-workspace-secondary'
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

const CHART_W = 280;
const CHART_H = 96;
const CHART_LEFT = 18;
const CHART_BOTTOM = 16;

/**
 * KAZI-1755 (Exam 0.19 "Overall chart") — the passport overall over the last 15 days: y 0–6, today last, a gap
 * for a `null` day (⛔ never 0). Every point `null` ⇒ `trendEmpty` in place of the chart.
 */
function OverallChart({ trend }: { trend: EnglishPassportTrend }) {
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
  const plotW = CHART_W - CHART_LEFT - 6;
  const plotH = CHART_H - CHART_BOTTOM - 6;
  const segments = seriesSegments(values, { width: plotW, height: plotH });
  const lastIndex = values.length - 1;
  const first = trend.points[0]?.date;
  const last = trend.points[lastIndex]?.date;
  return (
    <figure data-testid="ability-trend" className="space-y-1">
      <figcaption className="text-xs text-gray-500">{t('trendCaption')}</figcaption>
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="h-28 w-full text-kazi-navy"
        role="img"
        aria-label={t('trendCaption')}
      >
        <g transform="translate(0 6)">
          {[0, 2, 4, 6].map((v) => {
            const y = plotH - (v / 6) * plotH;
            return (
              <g key={v}>
                <line x1={CHART_LEFT} x2={CHART_LEFT + plotW} y1={y} y2={y} stroke="#E5E7EB" strokeWidth={1} />
                <text x={CHART_LEFT - 4} y={y + 3} textAnchor="end" fontSize={9} fill="#6B7280">
                  {v}
                </text>
              </g>
            );
          })}
          <g transform={`translate(${CHART_LEFT} 0)`} data-testid="ability-trend-series">
            <SeriesMarks segments={segments} todayIndex={lastIndex} dotRadius={3} />
          </g>
          {first ? (
            <text x={CHART_LEFT} y={plotH + 13} fontSize={9} fill="#6B7280">
              {formatShortDate(first, locale)}
            </text>
          ) : null}
          {last ? (
            <text x={CHART_LEFT + plotW} y={plotH + 13} textAnchor="end" fontSize={9} fill="#6B7280">
              {formatShortDate(last, locale)}
            </text>
          ) : null}
        </g>
      </svg>
    </figure>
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

const PSPARK_W = 240;
const PSPARK_H = 28;

/**
 * KAZI-1755 (Exam 0.21 "Progress") — a skill's 15 daily scores: no axes or labels, the shared 0–6 range, gaps for
 * `null` days, today's point marked. Fewer than two scored days ⇒ not drawn.
 */
function PassportSparkline({
  values,
  skill,
  label,
}: {
  values: ReadonlyArray<number | null>;
  skill: EnglishPassportSkill;
  label: string;
}) {
  if (scoredDays(values) < 2) return null;
  const segments = seriesSegments(values, { width: PSPARK_W, height: PSPARK_H });
  return (
    <svg
      data-testid={`ability-sparkline-${skill}`}
      viewBox={`-4 -4 ${PSPARK_W + 8} ${PSPARK_H + 8}`}
      preserveAspectRatio="none"
      className="h-8 w-full text-kazi-navy"
      role="img"
      aria-label={label}
    >
      <SeriesMarks segments={segments} todayIndex={values.length - 1} dotRadius={3} />
    </svg>
  );
}

/**
 * KAZI-1755 (Exam 0.19 "Grammar and vocabulary") — score with `objective.practised` (floor of `evidence_weight`,
 * ⛔ never `evidence_n`; at most 29 with `medium`), plus `objective.reference` with `medium`; `null` ⇒ a dash and
 * `objective.empty`. No latest-attempt score and no dimensions.
 */
function ObjectiveRow({
  id,
  cell,
  change,
  series,
}: {
  id: EnglishPassportObjectiveSkill;
  cell: EnglishPassportObjectiveCell | null;
  change: EnglishPassportChange | null;
  series: ReadonlyArray<number | null> | null;
}) {
  const t = useTranslations('english.ability');
  const name = t(`modality.${id}`);
  return (
    <section data-testid={`ability-row-${id}`} className="space-y-1 rounded-lg border border-gray-200 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-gray-800">{name}</h3>
        {cell ? (
          <span className="flex flex-wrap items-baseline justify-end gap-x-2">
            <span className="text-lg font-semibold tabular-nums text-gray-900">{formatAbilityScore(cell.score)}</span>
            <ChangeBadge change={change} testId={`ability-change-${id}`} />
          </span>
        ) : (
          <span className="text-sm text-gray-400">—</span>
        )}
      </div>
      {cell ? (
        <p className="text-xs text-gray-500" data-testid={`ability-objective-${id}`}>
          {t('objective.practised', { count: objectiveCount(cell) })}
          {cell.confidence === 'medium' ? ` · ${t('objective.reference')}` : ''}
        </p>
      ) : (
        <p className="text-xs text-gray-500">{t('objective.empty')}</p>
      )}
      {series ? <PassportSparkline values={series} skill={id} label={t('trendLine', { name })} /> : null}
    </section>
  );
}
