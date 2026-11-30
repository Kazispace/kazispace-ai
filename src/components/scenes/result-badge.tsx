import { Check, CircleHelp, Contrast, type LucideIcon } from 'lucide-react';

import type { ScenarioResult } from '@/types/scenario';
import { cn } from '@/lib/utils';

export const RESULT_KEY: Record<ScenarioResult, string> = {
  passed: 'result.passed',
  not_done: 'result.notDone',
  cannot_judge: 'result.cannotJudge',
};
/** One icon set, one size, on the text's line; the mark and the words carry the result, never colour (Accessibility). */
export const RESULT_MARK: Record<ScenarioResult, LucideIcon> = { passed: Check, not_done: Contrast, cannot_judge: CircleHelp };

/**
 * The result badge (kazispace-ui scenario-english.md, The list's tags, pill and badge): `surface-raised` fill,
 * `text-primary` label with its mark. Every result looks the same apart from its mark and words: never red,
 * never colour alone. Used on the scene list, the review's summary and the practice records (0.6).
 */
export function ResultBadge({
  result,
  label,
  testId,
  className,
}: {
  result: ScenarioResult;
  label: string;
  testId: string;
  className?: string;
}) {
  const Mark = RESULT_MARK[result];
  return (
    <span
      data-testid={testId}
      data-result={result}
      className={cn('inline-flex items-center gap-1 rounded-full bg-radio-surface-raised px-2 py-0.5 text-xs text-radio-text', className)}
    >
      <Mark className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {label}
    </span>
  );
}
