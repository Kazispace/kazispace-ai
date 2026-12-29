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
  MASTERY_TONE_CLASS,
  PASSPORT_ROW_LABEL,
  PASSPORT_SECTION_HEADING,
  masteryTone,
  objectiveCount,
  objectiveProgress,
  passportDisplay,
  passportLevel,
  type PassportLevel,
} from '@/lib/english-tutor/passport-view';
import {
  ChangeBadge,
  OverallChart,
  PassportSparkline,
  type PassportSeries,
} from '@/components/spaces/panels/passport-progress';
import { useSpaceStore } from '@/lib/store';
import type {
  EnglishAbility,
  EnglishAbilityModality,
  EnglishAbilityModalityId,
  EnglishAbilityWeakTag,
  EnglishPassportChange,
  EnglishPassportObjectiveCell,
  EnglishPassportObjectiveSkill,
  EnglishPassportProgress,
  EnglishPassportSkill,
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
  // KAZIOP-96: Passport mode rereads on opening and waits for that reading (null meanwhile, as while loading);
  // the panel keeps the 30 s cache.
  const { state, refetch } = useEnglishAbility({
    enabled: true,
    refreshKey,
    refetchOnMount: compact ? 'always' : undefined,
  });

  // Nothing until we know: where the backend gate is off the 503 would otherwise flash a
  // skeleton and then collapse, shifting EPP up (#232 review ⚪ · Owen 2026-10-13「remove it」).
  if (state.kind === 'unavailable' || state.kind === 'loading') return null;

  return (
    <section
      aria-labelledby="english-ability-heading"
      className="shrink-0 border-b border-gray-200/80"
    >
      <div className="px-4 pt-3">
        <h3
          id="english-ability-heading"
          className={`${compact ? PASSPORT_SECTION_HEADING : 'text-sm font-semibold'} text-kazi-navy`}
        >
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
  const skillSeries = (skill: EnglishPassportSkill): PassportSeries | null =>
    display === '0.21' && trend
      ? { values: trend.points.map((p) => p.skills?.[skill] ?? null), dates: trend.points.map((p) => p.date) }
      : null;
  const hasAny =
    MODALITY_ORDER.some((m) => ability.modalities[m]) ||
    (objective != null && OBJECTIVE_ORDER.some((s) => objective[s] || (objectiveProgress(ability, s)?.done ?? 0) > 0));
  // Exam 0.25 "Level" (D80): wherever a level is shown, say it is an estimate.
  const showsLevel =
    compact &&
    [
      passportLevel(ability, 'overall', overallScore),
      ...MODALITY_ORDER.map((m) => passportLevel(ability, m, ability.modalities[m]?.current)),
      ...(objective ? OBJECTIVE_ORDER.map((s) => passportLevel(ability, s, objective[s]?.score)) : []),
    ].some((level) => level !== null);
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
        <span
          data-testid="ability-overall-label"
          className={compact ? `${PASSPORT_ROW_LABEL} text-gray-800` : 'text-sm text-gray-600'}
        >
          {t('overall')}
        </span>
        <span className="flex flex-wrap items-baseline justify-end gap-x-2">
          {compact ? <LevelBadge level={passportLevel(ability, 'overall', overallScore)} testId="ability-level-overall" prominent /> : null}
          <span data-testid="ability-overall" className="text-2xl font-semibold tabular-nums text-kazi-navy">
            {formatAbilityScore(overallScore)}
            <span className="ml-1 text-xs font-normal text-gray-500">{t('outOf')}</span>
          </span>
          <ChangeBadge change={change?.overall ?? null} testId="ability-change-overall" prominent />
        </span>
      </div>
      {showsLevel ? (
        <p data-testid="ability-level-note" className="text-xs text-workspace-secondary">
          {t('levelNote')}
        </p>
      ) : null}
      {trend ? (
        <OverallChart
          trend={trend}
          name={t('overall')}
          score={formatAbilityScore(overallScore)}
          change={change?.overall ?? null}
        />
      ) : null}
      {MODALITY_ORDER.map((m) => (
        <ModalityCard
          key={m}
          id={m}
          modality={ability.modalities[m] ?? null}
          compact={compact}
          level={passportLevel(ability, m, ability.modalities[m]?.current)}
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
              progress={objectiveProgress(ability, s)}
              level={passportLevel(ability, s, objective[s]?.score)}
              change={change?.[s] ?? null}
              series={skillSeries(s)}
            />
          ))
        : null}
      {weak}
    </div>
  );
}

/** Exam 0.24 "Level", Passport mode only: the A1 to C2 level of the score beside it; nothing without a score. */
function LevelBadge({
  level,
  testId,
  prominent = false,
}: {
  level: PassportLevel | null;
  testId: string;
  prominent?: boolean;
}) {
  const t = useTranslations('english.ability');
  if (!level) return null;
  return (
    <span
      data-testid={testId}
      className={`self-center rounded-full bg-primary px-2.5 font-semibold text-white ${
        prominent ? 'py-1 text-sm' : 'py-0.5 text-xs'
      }`}
    >
      {t('level', { level })}
    </span>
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
        <h3
          id="english-weak-heading"
          className={`${compact ? PASSPORT_SECTION_HEADING : 'text-sm font-medium'} text-gray-800`}
        >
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
            if (compact) {
              return (
                <WeakPoint
                  key={w.tag}
                  name={name}
                  percent={percent}
                  mastery={t('mastery', { percent })}
                  evidence={t('evidence', { count: w.obs_count })}
                  colon={locale.startsWith('zh') ? '：' : ': '}
                />
              );
            }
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

/**
 * KAZI-1755 (kazispace-ui Exam 0.23, "Weakest points"), Passport mode: the name (`body-sm`) and the bare percentage
 * (`heading`, tabular) on one line; a full-width 6px rounded bar (track `color.border.default`, fill at least 6px)
 * and the evidence caption under it. Percentage and fill share the mastery's colour (`masteryTone`). The bar and
 * the visible text are hidden from assistive technology; the point's accessible name is name, mastery and evidence.
 */
function WeakPoint({
  name,
  percent,
  mastery,
  evidence,
  colon,
}: {
  name: string;
  percent: number;
  mastery: string;
  evidence: string;
  colon: string;
}) {
  const tone = MASTERY_TONE_CLASS[masteryTone(percent)];
  return (
    <li data-testid="weak-point" data-tone={masteryTone(percent)} className="rounded-lg border border-gray-200 p-3">
      <span className="sr-only" data-testid="weak-point-name">{`${name}${colon}${mastery} · ${evidence}`}</span>
      <div aria-hidden="true">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 text-sm text-gray-800">{name}</p>
          <p data-testid="weak-point-percent" className={`${PASSPORT_SECTION_HEADING} shrink-0 tabular-nums ${tone.text}`}>
            {percent}%
          </p>
        </div>
        <div data-testid="weak-point-bar" className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-workspace-border">
          <div
            data-testid="weak-point-fill"
            className={`h-full min-w-[6px] rounded-full ${tone.bg}`}
            style={{ width: `${percent}%` }}
          />
        </div>
        <p className="mt-1 text-xs text-workspace-secondary">{evidence}</p>
      </div>
    </li>
  );
}

function ModalityCard({
  id,
  modality,
  compact,
  level,
  change = null,
  series = null,
}: {
  id: EnglishAbilityModalityId;
  modality: EnglishAbilityModality | null;
  compact: boolean;
  /** Exam 0.24 "Level", Passport mode only. */
  level: PassportLevel | null;
  /** KAZI-1755 (Exam 0.21 "Progress"), Passport mode only. */
  change?: EnglishPassportChange | null;
  series?: PassportSeries | null;
}) {
  const t = useTranslations('english.ability');
  const tEnvelope = useTranslations('english.envelope');
  const name = t(`modality.${id}`);

  if (!modality) {
    return (
      <section data-testid={`ability-row-${id}`} className="rounded-lg border border-gray-200 p-3">
        <div className="flex items-baseline justify-between">
          <h3 className={compact ? `${PASSPORT_ROW_LABEL} text-gray-800` : 'text-sm font-medium text-gray-800'}>
            {name}
          </h3>
          <span className="text-sm text-gray-400">—</span>
        </div>
        <p className="mt-1 text-xs text-gray-500">{t('modalityEmpty')}</p>
        {series ? <PassportSparkline series={series} skill={id} name={name} score="—" change={change} /> : null}
      </section>
    );
  }

  const trend = compact ? null : trendLabel(tEnvelope, modality.trend);
  const latest = latestPoint(modality);

  return (
    <section data-testid={`ability-row-${id}`} className="space-y-2 rounded-lg border border-gray-200 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={compact ? `${PASSPORT_ROW_LABEL} text-gray-800` : 'text-sm font-medium text-gray-800'}>
          {name}
        </h3>
        <span className="flex flex-wrap items-baseline justify-end gap-x-2">
          {compact ? <LevelBadge level={level} testId={`ability-level-${id}`} /> : null}
          <span
            data-testid={`ability-score-${id}`}
            className={
              compact
                ? `${PASSPORT_ROW_LABEL} tabular-nums text-gray-900`
                : 'text-lg font-semibold tabular-nums text-gray-900'
            }
          >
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
      {compact && series ? (
        <PassportSparkline
          series={series}
          skill={id}
          name={name}
          score={formatAbilityScore(modality.current)}
          change={change}
        />
      ) : null}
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
 * KAZI-1755 (Exam 0.19 "Grammar and vocabulary") — score with `objective.practised` (floor of `evidence_weight`,
 * ⛔ never `evidence_n`; at most 29 with `medium`), plus `objective.reference` with `medium`. KAZI-1779 (Exam 0.26):
 * before 10 questions, `objective.placing` and `objective.progress`
 * with no score, level, change or sparkline; no progress sent ⇒ a dash and `objective.empty`. No latest-attempt
 * score and no dimensions.
 */
function ObjectiveRow({
  id,
  cell,
  progress,
  level,
  change,
  series,
}: {
  id: EnglishPassportObjectiveSkill;
  cell: EnglishPassportObjectiveCell | null;
  progress: EnglishPassportProgress | null;
  level: PassportLevel | null;
  change: EnglishPassportChange | null;
  series: PassportSeries | null;
}) {
  const t = useTranslations('english.ability');
  const name = t(`modality.${id}`);
  return (
    <section data-testid={`ability-row-${id}`} className="space-y-1 rounded-lg border border-gray-200 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={`${PASSPORT_ROW_LABEL} text-gray-800`}>{name}</h3>
        {cell ? (
          <span className="flex flex-wrap items-baseline justify-end gap-x-2">
            <LevelBadge level={level} testId={`ability-level-${id}`} />
            <span data-testid={`ability-score-${id}`} className={`${PASSPORT_ROW_LABEL} tabular-nums text-gray-900`}>
              {formatAbilityScore(cell.score)}
            </span>
            <ChangeBadge change={change} testId={`ability-change-${id}`} />
          </span>
        ) : progress ? (
          <span data-testid={`ability-placing-${id}`} className="text-xs text-workspace-secondary">
            {t('objective.placing')}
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
      ) : progress ? (
        <p className="text-xs tabular-nums text-gray-500" data-testid={`ability-progress-${id}`}>
          {t('objective.progress', { done: progress.done, needed: progress.needed })}
        </p>
      ) : (
        <p className="text-xs text-gray-500">{t('objective.empty')}</p>
      )}
      {cell && series ? (
        <PassportSparkline
          series={series}
          skill={id}
          name={name}
          score={formatAbilityScore(cell.score)}
          change={change}
        />
      ) : null}
    </section>
  );
}
