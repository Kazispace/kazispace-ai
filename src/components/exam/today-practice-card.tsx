'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { useNbaAction } from '@/hooks/use-nba-action';
import { createFocusSet } from '@/lib/exam-form/api';
import { cn } from '@/lib/utils';
import { parseDailyPractice, pointName, readCurrentSet, setName, type CurrentSet } from '@/lib/exam-form/model';

/**
 * KAZI-1841 (kazispace-ui Exam 0.33 "Today's practice"): a card at the top of Exam when the suggested next step is
 * `daily_practice`. Any other action type shows nothing here. Start begins a set on yesterday's weak point, as the
 * result card's Practise this does; once today's set is done the card says so with the day count.
 *
 * The caller places it: above Chat mode's content and on Level Sprint's home page, never in Passport mode. It shows
 * nothing while a set is in progress: only one set is open at a time (Exam 0.7.2), so Start would open a second one.
 */
export function TodayPracticeCard({
  locale,
  onStarted,
  className,
}: {
  locale: string;
  /** Level Sprint's home page shows it as a card with its own border; Chat mode as a band above the chat. */
  className?: string;
  onStarted: (set: CurrentSet) => void;
}) {
  const t = useTranslations('exam.today');
  const tForm = useTranslations('exam.form');
  const { nba } = useNbaAction();
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);

  const action = nba?.next_best_action;
  const daily = action?.action_type === 'daily_practice' ? parseDailyPractice(action.daily_practice) : null;
  // Not done and nothing to start ⇒ the card would offer nothing, so it does not show.
  if (!daily || readCurrentSet() !== null || (!daily.doneToday && !daily.weak.start)) return null;

  const point = pointName(daily.weak, locale);
  const start = async () => {
    const exam = daily.weak.start?.exam_type;
    if (starting || !exam) return;
    setStarting(true);
    setFailed(false);
    const next = await createFocusSet(daily.weak, setName(tForm(`exams.${exam}`), point, locale));
    setStarting(false);
    if (next) onStarted(next);
    else setFailed(true);
  };

  return (
    <section
      data-testid="exam-today"
      aria-labelledby="exam-today-title"
      aria-busy={starting}
      className={cn('shrink-0 border-b border-workspace-border bg-white px-4 py-3', className)}
    >
      <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="exam-today-title" className="text-base font-semibold leading-tight text-workspace-text">
            {t('title')}
          </h2>
          <p data-testid="exam-today-text" className="mt-1 text-sm text-workspace-secondary">
            {daily.doneToday ? t('done', { count: daily.practiceDays }) : t('description', { count: daily.size, point })}
          </p>
        </div>
        {daily.doneToday ? null : (
          <Button
            type="button"
            size="sm"
            className="min-h-[44px] shrink-0"
            disabled={starting}
            data-testid="exam-today-start"
            onClick={() => void start()}
          >
            {t('start')}
          </Button>
        )}
      </div>
      {failed ? (
        <p role="alert" data-testid="exam-today-failed" className="mx-auto mt-2 w-full max-w-content text-sm text-red-600">
          {tForm('startFailed')}
        </p>
      ) : null}
    </section>
  );
}
