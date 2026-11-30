'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Check, CircleHelp, Contrast, Loader2, X, type LucideIcon } from 'lucide-react';

import { BackLink } from '@/components/navigation/back-link';
import { newRadioRequestId } from '@/lib/radio/api';
import { SCENARIO_CODE_NO_REVIEW, getScenarioReview, postScenarioEvents } from '@/lib/scenario/api';
import { isScenarioLocale, sceneCardHref, scenesHref } from '@/lib/scenario/routes';
import { finishedSceneFor } from '@/lib/scenario/session';
import type { ScenarioGoalLevel, ScenarioResult, ScenarioReview, ScenarioReviewGoal } from '@/types/scenario';
import { RADIO_PAGE } from '@/lib/radio/theme';
import { cn } from '@/lib/utils';

/** `pending` with no `retry_after_ms`, or the network failed: ask again after this. */
export const REVIEW_POLL_MS = 1_500;
/** Network failures in a row before the review says it cannot be read. */
export const REVIEW_NETWORK_TRIES = 4;

export const RESULT_KEY: Record<ScenarioResult, string> = {
  passed: 'result.passed',
  not_done: 'result.notDone',
  cannot_judge: 'result.cannotJudge',
};
const LEVEL_KEY: Record<ScenarioGoalLevel, string> = {
  met: 'goal.met',
  partial: 'goal.partial',
  not_met: 'goal.notMet',
  unknown: 'goal.unknown',
};
/** A mark and its label text, never colour alone (Accessibility). */
/** One icon set, one size, on the text's line (KAZI-1537: the ◐ glyph was smaller than ✓ and sat low). */
const LEVEL_MARK: Record<ScenarioGoalLevel, LucideIcon> = { met: Check, partial: Contrast, not_met: X, unknown: CircleHelp };

type State =
  | { kind: 'pending' }
  | { kind: 'review'; review: ScenarioReview }
  | { kind: 'none' }
  | { kind: 'error' };

/**
 * A scene's review (KAZI-1502; kazispace-ui scenario-english.md 0.1, Review · Result labels): goal by goal
 * what was done, with the user's own words as evidence, and up to three better ways to say something. Never a
 * score out of 100, never an exam or CEFR level.
 *
 * The app shows what it is sent: a scene whose result is not shown (`result` and `goals` null) still has its
 * fixes and expressions, and nothing is said about what is missing.
 */
export function SceneReview({ locale, sessionId, cardKey = null }: { locale: string; sessionId: string; cardKey?: string | null }) {
  const t = useTranslations('scenes');
  const tNav = useTranslations('nav');
  const tStates = useTranslations('states');
  const [state, setState] = useState<State>({ kind: 'pending' });
  const [attempt, setAttempt] = useState(0);
  // What the scene handed over (in memory): the card, and how its last scene came out before this one.
  const finished = finishedSceneFor(sessionId);
  // "Practise this scene again" needs the card: from the scene just finished, or from the records row that opened this.
  const againKey = finished?.cardKey ?? cardKey;
  const offered = isScenarioLocale(locale);

  useEffect(() => {
    if (!offered) return;
    let gone = false;
    setState({ kind: 'pending' });
    void (async () => {
      let failures = 0;
      while (!gone) {
        const res = await getScenarioReview(sessionId);
        if (gone) return;
        if (res.success && res.data) {
          if (res.data.status !== 'pending') {
            setState({ kind: 'review', review: res.data });
            return;
          }
          failures = 0;
          await new Promise((r) => setTimeout(r, res.data?.retry_after_ms ?? REVIEW_POLL_MS));
          continue;
        }
        if (res.status === 409 && res.errorCode === SCENARIO_CODE_NO_REVIEW) {
          // Nothing was said, or the scene ended in care.
          setState({ kind: 'none' });
          return;
        }
        failures += 1;
        if (res.errorCode !== 'NETWORK_ERROR' || failures >= REVIEW_NETWORK_TRIES) {
          setState({ kind: 'error' });
          return;
        }
        await new Promise((r) => setTimeout(r, REVIEW_POLL_MS));
      }
    })();
    return () => {
      gone = true;
    };
  }, [sessionId, attempt, offered]);

  const again = useRef(false);
  const onAgain = () => {
    // Reported once, for the scene just reviewed; best effort.
    if (again.current) return;
    again.current = true;
    const events = [{ client_event_id: newRadioRequestId('ev'), kind: 'scenario_retry' as const }];
    void postScenarioEvents(sessionId, events).catch(() => undefined);
  };

  const listHref = scenesHref(locale);
  const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-radio-muted text-radio-text px-4 text-sm hover:bg-radio-surface-raised';
  const review = state.kind === 'review' ? state.review : null;

  return (
    <div className={cn('flex h-full flex-col', RADIO_PAGE)} data-testid="scene-review" data-state={state.kind}>
      <header className="bg-radio-bar">
        <div className="mx-auto w-full max-w-lg px-4">
          <BackLink href={listHref} label={tNav('scenes')} tone="scenes" />
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg flex-1 space-y-5 overflow-y-auto px-4 pb-6 pt-2">
        {!offered ? null : state.kind === 'pending' ? (
          <p role="status" className="flex items-center gap-2 text-sm text-radio-secondary" data-testid="scene-review-wait">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('review.wait')}
          </p>
        ) : state.kind === 'none' ? (
          <>
            <p className="text-sm text-radio-secondary" data-testid="scene-review-none">
              {t('review.none')}
            </p>
            <Link href={listHref} className={button} data-testid="scene-review-done">
              {t('done')}
            </Link>
          </>
        ) : state.kind === 'error' || !review ? (
          <div className="flex items-center gap-3 text-sm text-radio-secondary" data-testid="scene-review-error">
            <span>{t('unavailable')}</span>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className={button}>
              {tStates('retry')}
            </button>
          </div>
        ) : (
          <>
            {review.result ? (
              // `cannot_judge` is not a failure and is not drawn as one: no red (Result labels).
              <h1 className="text-xl font-semibold text-radio-text" data-testid="scene-review-result">
                {t(RESULT_KEY[review.result])}
              </h1>
            ) : null}
            {finished?.lastResult && review.goals ? (
              <p className="text-sm text-radio-muted" data-testid="scene-review-last-time">
                {t('review.lastTime', { met: finished.lastResult.goals_met, total: finished.lastResult.goals_total })}
              </p>
            ) : null}
            {review.goals ? (
              <ul className="space-y-3" data-testid="scene-review-goals">
                {review.goals.map((goal) => (
                  <GoalRow key={goal.key} goal={goal} />
                ))}
              </ul>
            ) : null}
            {review.status === 'failed' ? (
              <section data-testid="scene-review-failed">
                <p className="text-sm text-radio-secondary">{t('review.failed')}</p>
                <h2 className="mt-3 text-sm font-semibold text-radio-text">{t('review.yourLines')}</h2>
                <ul className="mt-2 space-y-1">
                  {review.lines.map((said, i) => (
                    <li key={i} lang="en" className="text-sm text-radio-secondary">
                      {said}
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <>
                {review.fixes.length ? (
                  <section aria-labelledby="scene-review-fixes" data-testid="scene-review-fixes">
                    <h2 id="scene-review-fixes" className="text-sm font-semibold text-radio-text">
                      {t('review.fixes')}
                    </h2>
                    <ul className="mt-2 space-y-3">
                      {review.fixes.slice(0, 3).map((fix, i) => (
                        <li key={i} className="rounded-xl bg-radio-surface p-3" data-testid="scene-review-fix">
                          <p lang="en" className="text-sm text-radio-muted">
                            {fix.said}
                          </p>
                          <p lang="en" className="mt-1 text-sm font-medium text-radio-text">
                            {fix.better}
                          </p>
                          <p className="mt-1 text-xs text-radio-secondary">{fix.why_zh}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {review.expressions.length ? (
                  <section aria-labelledby="scene-review-expressions" data-testid="scene-review-expressions">
                    <h2 id="scene-review-expressions" className="text-sm font-semibold text-radio-text">
                      {t('review.expressions')}
                    </h2>
                    <ul className="mt-2 space-y-1">
                      {review.expressions.map((e) => (
                        <li key={e.text} lang="en" className="text-sm text-radio-secondary">
                          {e.text}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </>
            )}
            <div className="flex flex-wrap gap-2">
              {againKey ? (
                <Link href={sceneCardHref(locale, againKey)} onClick={onAgain} className={button} data-testid="scene-review-again">
                  {t('review.again')}
                </Link>
              ) : null}
              <Link href={listHref} className={button} data-testid="scene-review-other">
                {t('review.other')}
              </Link>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function GoalRow({ goal }: { goal: ScenarioReviewGoal }) {
  const t = useTranslations('scenes');
  const level = goal.level ?? null;
  // `reason` is a code for KaziSpace's use and is never shown.
  const evidence =
    level === 'unknown' ? null : goal.evidence || null;
  return (
    <li className="rounded-xl bg-radio-surface p-3" data-testid="scene-review-goal" data-level={level ?? ''}>
      <p className="text-sm text-radio-text">{goal.text}</p>
      {level ? (
        <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-radio-text" data-testid="scene-review-level">
          <LevelMark level={level} />
          {t(LEVEL_KEY[level])}
        </p>
      ) : null}
      {evidence ? (
        <p lang="en" className="mt-1 text-sm text-radio-secondary" data-testid="scene-review-evidence">
          {evidence}
        </p>
      ) : level === 'not_met' ? (
        <p className="mt-1 text-sm text-radio-muted" data-testid="scene-review-evidence">
          {t('review.neverSaid')}
        </p>
      ) : level === 'unknown' ? (
        <p className="mt-1 text-sm text-radio-muted" data-testid="scene-review-evidence">
          {t('review.unknown')}
        </p>
      ) : null}
    </li>
  );
}

function LevelMark({ level }: { level: ScenarioGoalLevel }) {
  const Icon = LEVEL_MARK[level];
  return <Icon className="h-4 w-4 shrink-0" aria-hidden data-testid="scene-review-mark" data-mark={level} />;
}
