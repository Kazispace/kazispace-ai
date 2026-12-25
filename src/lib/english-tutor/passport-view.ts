/**
 * KAZI-1755 — pure helpers for the ability in Exam's Passport mode (kazispace-ui Exam 0.21, "Passport mode" →
 * "Ability": "When the new data is missing", "Overall chart", "Grammar and vocabulary", "Progress").
 */
import type {
  EnglishAbility,
  EnglishPassportObjectiveCell,
  EnglishPassportObjectiveSkill,
  EnglishPassportProgress,
  EnglishPassportSkill,
  EnglishPassportTrend,
} from '@/types/english-ability';

/** The 0–6 range shared by the overall chart and every sparkline. */
export const PASSPORT_SCALE_MAX = 6;
/** With `confidence: medium`, the count shown is at most this (the server may round 29.996 to 30.0). */
export const MEDIUM_COUNT_CAP = 29;

/**
 * Which spec version the response can be shown as:
 * - `0.18`: `passport_trend` null / missing — score is `overall`, no chart, no grammar / vocabulary rows;
 * - `0.19`: trend present but no `change`, or its points carry no `skills` — chart and grammar / vocabulary rows,
 *   no change and no sparklines;
 * - `0.21`: all of it.
 */
export type PassportDisplay = '0.18' | '0.19' | '0.21';

export function passportDisplay(ability: EnglishAbility): PassportDisplay {
  const trend = ability.passport_trend;
  if (!trend || !Array.isArray(trend.points)) return '0.18';
  const hasSkills =
    trend.points.length > 0 && trend.points.every((p) => p.skills != null && typeof p.skills === 'object');
  return trend.change != null && hasSkills ? '0.21' : '0.19';
}

/** The count next to a grammar / vocabulary score: floor(`evidence_weight`), ⛔ never `evidence_n`; ≤ 29 when medium. */
export function objectiveCount(cell: EnglishPassportObjectiveCell): number {
  const w = typeof cell.evidence_weight === 'number' && Number.isFinite(cell.evidence_weight) ? cell.evidence_weight : 0;
  const n = Math.max(0, Math.floor(w));
  return cell.confidence === 'medium' ? Math.min(n, MEDIUM_COUNT_CAP) : n;
}

/** Questions needed before a grammar or vocabulary score shows (Exam 0.26); only for servers that do not send it. */
export const OBJECTIVE_NEEDED = 30;

/**
 * Exam 0.26 "Grammar and vocabulary": a score shows only with `high` confidence. A `medium` cell (a server before
 * KAZI-1779) counts as no score yet.
 */
export function objectiveCell(
  ability: Pick<EnglishAbility, 'objective'>,
  skill: EnglishPassportObjectiveSkill
): EnglishPassportObjectiveCell | null {
  const cell = ability.objective?.[skill];
  return cell?.confidence === 'high' ? cell : null;
}

/** Practice towards the score while there is none; null when the server gives nothing to count. */
export function objectiveProgress(
  ability: Pick<EnglishAbility, 'objective' | 'objective_progress'>,
  skill: EnglishPassportObjectiveSkill
): EnglishPassportProgress | null {
  const sent = ability.objective_progress?.[skill];
  if (sent && Number.isFinite(sent.done) && Number.isFinite(sent.needed)) return sent;
  const cell = ability.objective?.[skill];
  return cell?.confidence === 'medium' ? { done: objectiveCount(cell), needed: OBJECTIVE_NEEDED } : null;
}

export interface SeriesPoint {
  /** Day slot, 0 = oldest; the last slot is today. */
  index: number;
  x: number;
  y: number;
  score: number;
}

/**
 * Line segments for a daily series on a fixed 0–6 scale. Every day keeps its slot on the x axis, and a `null` day
 * breaks the line (a gap, ⛔ never drawn as 0). A run of one scored day is a one-point segment (drawn as a dot).
 */
export function seriesSegments(
  values: ReadonlyArray<number | null | undefined>,
  { width, height, max = PASSPORT_SCALE_MAX }: { width: number; height: number; max?: number }
): SeriesPoint[][] {
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const segments: SeriesPoint[][] = [];
  let run: SeriesPoint[] = [];
  values.forEach((v, index) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      if (run.length) segments.push(run);
      run = [];
      return;
    }
    run.push({
      index,
      x: values.length > 1 ? index * step : width / 2,
      y: height - (Math.min(Math.max(v, 0), max) / max) * height,
      score: v,
    });
  });
  if (run.length) segments.push(run);
  return segments;
}

export function scoredDays(values: ReadonlyArray<number | null | undefined>): number {
  return values.filter((v) => typeof v === 'number' && Number.isFinite(v)).length;
}

export function overallSeries(trend: EnglishPassportTrend): Array<number | null> {
  return trend.points.map((p) => (typeof p.overall === 'number' ? p.overall : null));
}

/** `YYYY-MM-DD` as a short date in the UI language; the raw string when it does not parse. */
export function formatShortDate(isoDate: string, locale: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate ?? '');
  if (!m) return isoDate ?? '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  try {
    return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(d);
  } catch {
    return isoDate;
  }
}

/**
 * KAZI-1755 (kazispace-ui Exam 0.23, "Weakest points") — one colour for a point's percentage and its bar, by the
 * percentage shown: below 40 `color.exam.score-low`, 40–69 `color.feedback.warning`, 70 and above
 * `color.exam.score-good`.
 */
export type MasteryTone = 'low' | 'mid' | 'good';

export function masteryTone(percent: number): MasteryTone {
  if (percent < 40) return 'low';
  if (percent < 70) return 'mid';
  return 'good';
}

export const MASTERY_TONE_CLASS: Record<MasteryTone, { text: string; bg: string }> = {
  low: { text: 'text-exam-score-low', bg: 'bg-exam-score-low' },
  mid: { text: 'text-feedback-warning', bg: 'bg-feedback-warning' },
  good: { text: 'text-exam-score-good', bg: 'bg-exam-score-good' },
};

/** The overall score Passport mode shows: `overall` in the 0.18 display, else `passport_overall`. */
export function passportOverallScore(ability: EnglishAbility): number | null {
  const v = passportDisplay(ability) === '0.18' ? ability.overall : ability.passport_overall;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * KAZI-1755 (kazispace-ui Exam 0.23, "Type"), Passport mode only: two semibold heading levels. Section =
 * `text.style.heading` (16px / 600 / 1.25); row = `text.style.label-lg` in semibold (14px / 600 / 1.25), for the row
 * names and their scores. The repo has no text-style utilities, so these are the Tailwind equivalents of the tokens.
 */
export const PASSPORT_SECTION_HEADING = 'text-base font-semibold leading-tight';
export const PASSPORT_ROW_LABEL = 'text-sm font-semibold leading-tight';

/**
 * Exam 0.24 "Level": the A1 to C2 level beside a score. The server sends it (`passport_levels`, KAZI-1778), with a
 * margin of 0.10 at a boundary so a small change of score does not flip it. While a server does not send it, it is
 * read off the score as shown, rounded to two decimals, with no margin (`levelOfScore`). Null without a score.
 */
export const PASSPORT_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type PassportLevel = (typeof PASSPORT_LEVELS)[number];
/** Each level's lower bound: the major levels of the server's level map (`cefr_sub_v1`). */
const LEVEL_FROM = [0, 1.5, 2.5, 3.5, 4.5, 5.5] as const;

export function levelOfScore(score: number | null | undefined): PassportLevel | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  const shown = Number(score.toFixed(2));
  let level: PassportLevel = 'A1';
  LEVEL_FROM.forEach((from, i) => {
    if (shown >= from) level = PASSPORT_LEVELS[i];
  });
  return level;
}

export function passportLevel(
  ability: Pick<EnglishAbility, 'passport_levels'>,
  key: 'overall' | EnglishPassportSkill,
  score: number | null | undefined
): PassportLevel | null {
  const byScore = levelOfScore(score);
  if (byScore == null) return null;
  const sent = ability.passport_levels?.[key];
  return PASSPORT_LEVELS.find((level) => level === sent) ?? byScore;
}
