import { Check, CircleHelp, Contrast, Star, TrendingUp, type LucideIcon } from 'lucide-react';

import type { ScenarioGrade, ScenarioResult } from '@/types/scenario';
import { cn } from '@/lib/utils';

export const RESULT_KEY: Record<ScenarioResult, string> = {
  passed: 'result.passed',
  not_done: 'result.notDone',
  cannot_judge: 'result.cannotJudge',
};
/** One icon set, one size, on the text's line; the mark and the words carry the result, never colour (Accessibility). */
export const RESULT_MARK: Record<ScenarioResult, LucideIcon> = { passed: Check, not_done: Contrast, cannot_judge: CircleHelp };

/** Scenario English 0.11, Grade: where `grade` is not null the badge shows the grade label in the result's place. */
export const GRADE_KEY: Record<ScenarioGrade, string> = {
  excellent: 'grade.excellent',
  good: 'grade.good',
  needs_work: 'grade.needsWork',
};
export const GRADE_MARK: Record<ScenarioGrade, LucideIcon> = { excellent: Star, good: Check, needs_work: TrendingUp };

/** The key of the badge's label: the grade's when there is one, else the result's. */
export function badgeKey(result: ScenarioResult, grade?: ScenarioGrade | null): string {
  return grade && GRADE_KEY[grade] ? GRADE_KEY[grade] : RESULT_KEY[result];
}

/**
 * The result badge (kazispace-ui scenario-english.md, The list's tags, pill and badge): `surface-raised` fill,
 * `text-primary` label with its mark. Every result looks the same apart from its mark and words: never red,
 * never colour alone. Used on the scene list, the review's summary and the practice records (0.6).
 */
export function ResultBadge({
  result,
  grade,
  label,
  testId,
  className,
}: {
  result: ScenarioResult;
  /** One look for every grade: only the mark and the words differ (Grade). */
  grade?: ScenarioGrade | null;
  label: string;
  testId: string;
  className?: string;
}) {
  const Mark = grade && GRADE_MARK[grade] ? GRADE_MARK[grade] : RESULT_MARK[result];
  return (
    <span
      data-testid={testId}
      data-result={result}
      data-grade={grade ?? undefined}
      className={cn('inline-flex items-center gap-1 rounded-full bg-radio-surface-raised px-2 py-0.5 text-xs text-radio-text', className)}
    >
      <Mark className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {label}
    </span>
  );
}
